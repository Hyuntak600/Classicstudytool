import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXTENSIONS = new Set(['.html', '.js', '.mjs', '.cjs', '.css', '.json']);
const SCAN_DIRS = ['data', 'i18n', 'scripts', path.join('img', 'covers')];
const CONCURRENCY = 6;
const TIMEOUT_MS = 10000;
const SLOW_MS = 3000;
const MAX_REDIRECTS = 8;
const URL_PATTERN = /https?:\/\/[^\s"'<>`]+/gi;
const hostQueues = new Map();
const hostNextRequest = new Map();

function sourceFiles() {
  const files = fs.readdirSync(ROOT, { withFileTypes: true })
    .filter(entry => entry.isFile() && EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .map(entry => path.join(ROOT, entry.name));

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && EXTENSIONS.has(path.extname(entry.name).toLowerCase())) files.push(file);
    }
  }

  for (const dir of SCAN_DIRS) {
    const fullPath = path.join(ROOT, dir);
    if (fs.existsSync(fullPath)) walk(fullPath);
  }
  return files;
}

function trimUrl(value) {
  let url = value.replace(/&amp;/g, '&').replace(/\\+$/, '').replace(/[.,;:!?]+$/, '');
  for (const [close, open] of [[')', '('], [']', '['], ['}', '{']]) {
    while (url.endsWith(close) && (url.split(close).length - 1) > (url.split(open).length - 1)) {
      url = url.slice(0, -1);
    }
  }
  return url;
}

function skipReason(value, url) {
  const host = url.hostname.toLowerCase();
  if (host === 'www.w3.org' || host === 'schemas.openxmlformats.org' || host === 'www.sitemaps.org') return 'XML namespace';
  if (host.endsWith('.example') || /YOUR[_-](?:DOMAIN|KOFI|TAG)/i.test(value)) return 'placeholder';
  if (/[{}]|\$\{/.test(value)) return 'URL template';
  if (host === 'api.github.com' || host === 'generativelanguage.googleapis.com') return 'API endpoint';
  if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(host) && url.pathname === '/') return 'preconnect origin';
  if (host === 'www' || !host.includes('.')) return 'incomplete URL';
  return '';
}

function collectLinks(files) {
  const links = new Map();
  const skipped = new Map();

  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const match of line.matchAll(URL_PATTERN)) {
        const value = trimUrl(match[0]);
        let url;
        try {
          url = new URL(value);
        } catch {
          continue;
        }
        const reason = skipReason(value, url);
        if (reason) {
          skipped.set(reason, (skipped.get(reason) || 0) + 1);
          continue;
        }
        url.hash = '';
        const key = url.href;
        if (!links.has(key)) links.set(key, { url: key, locations: [] });
        links.get(key).locations.push(`${path.relative(ROOT, file).replace(/\\/g, '/')}:${index + 1}`);
      }
    });
  }
  return { links: [...links.values()], skipped };
}

async function request(url, method) {
  const host = new URL(url).host;
  const previous = hostQueues.get(host) || Promise.resolve();
  let release;
  hostQueues.set(host, new Promise(resolve => { release = resolve; }));
  await previous;
  // Commons rate-limits bulk checks; serialize its requests and leave 500 ms between them.
  const delayMs = host === 'commons.wikimedia.org' ? 500 : 0;
  const waitMs = Math.max(0, (hostNextRequest.get(host) || 0) - Date.now());
  if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
  hostNextRequest.set(host, Date.now() + delayMs);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  // Measure response time, not the deliberate host-queue wait above.
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method,
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'SiteCheck/1.0 (generic client)',
        Accept: '*/*',
        ...(method === 'GET' ? { Range: 'bytes=0-0' } : {})
      }
    });
    return { response, ms: Date.now() - started };
  } catch (error) {
    error.requestMs = Date.now() - started;
    throw error;
  } finally {
    clearTimeout(timer);
    release();
  }
}

async function discard(response) {
  if (response.body) await response.body.cancel().catch(() => {});
}

async function checkLink(link) {
  let ms = 0;
  const redirects = [];
  let current = link.url;
  let method = 'HEAD';

  try {
    for (let count = 0; count <= MAX_REDIRECTS; count++) {
      const requestResult = await request(current, method);
      const response = requestResult.response;
      ms += requestResult.ms;
      if (method === 'HEAD' && [403, 404, 405, 410, 501].includes(response.status)) {
        await discard(response);
        method = 'GET';
        continue;
      }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        await discard(response);
        if (!location) {
          return { ...link, status: response.status, finalUrl: current, redirects, ms, error: 'redirect has no Location header' };
        }
        const target = new URL(location, current).href;
        redirects.push({ status: response.status, from: current, to: target });
        current = target;
        method = 'HEAD';
        continue;
      }
      await discard(response);
      return {
        ...link,
        status: response.status,
        finalUrl: current,
        redirects,
        ms,
        ok: (response.status >= 200 && response.status < 300) || response.status === 416
      };
    }
    return { ...link, status: 0, finalUrl: current, redirects, ms, error: `more than ${MAX_REDIRECTS} redirects` };
  } catch (error) {
    return {
      ...link,
      status: 0,
      finalUrl: current,
      redirects,
      ms: ms + (error.requestMs || 0),
      error: error.name === 'AbortError' ? `timeout after ${TIMEOUT_MS}ms` : error.message
    };
  }
}

function printGroup(title, rows, format) {
  console.log(`\n${title} (${rows.length})`);
  if (!rows.length) {
    console.log('  none');
    return;
  }
  for (const row of rows) console.log(`  ${format(row)}\n    ${row.locations.slice(0, 3).join(', ')}${row.locations.length > 3 ? ` (+${row.locations.length - 3} more)` : ''}`);
}

function printRateLimited(rows) {
  console.log(`\nRate limited; not confirmed broken (${rows.length})`);
  if (!rows.length) {
    console.log('  none');
    return;
  }
  const hosts = new Map();
  for (const row of rows) {
    const host = new URL(row.url).hostname;
    if (!hosts.has(host)) hosts.set(host, []);
    hosts.get(host).push(row);
  }
  for (const [host, hostRows] of hosts) {
    console.log(`  ${host}: ${hostRows.length} URLs`);
    for (const row of hostRows.slice(0, 5)) console.log(`    ${row.url} — ${row.locations[0]}`);
    if (hostRows.length > 5) console.log(`    …and ${hostRows.length - 5} more`);
  }
}

async function main() {
  const files = sourceFiles();
  const { links, skipped } = collectLinks(files);
  console.log(`Checking ${links.length} unique external URLs from ${files.length} source files (concurrency ${CONCURRENCY})…`);
  let next = 0;
  const results = new Array(links.length);
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, links.length) }, async () => {
    while (next < links.length) {
      const index = next++;
      results[index] = await checkLink(links[index]);
      if ((index + 1) % 25 === 0 || index + 1 === links.length) {
        console.log(`  checked ${index + 1}/${links.length}`);
      }
    }
  }));

  const rateLimited = results.filter(result => result.status === 429);
  const requestErrors = results.filter(result => !result.ok && result.status === 0);
  const broken = results.filter(result => !result.ok && result.status !== 429 && result.status !== 0);
  const redirected = results.filter(result => result.redirects.length > 0);
  const slow = results.filter(result => result.ms >= SLOW_MS);
  printGroup('Broken or inaccessible links', broken, row =>
    `${row.status || 'ERR'} ${row.url}${row.error ? ` — ${row.error}` : ''}${row.finalUrl !== row.url ? ` → ${row.finalUrl}` : ''}`);
  printGroup('Request errors; not confirmed broken', requestErrors, row =>
    `${row.url} — ${row.error || 'request failed'}`);
  printRateLimited(rateLimited);
  printGroup('Redirected links', redirected, row =>
    `${row.redirects.map(redirect => `${redirect.status} ${redirect.from} → ${redirect.to}`).join('; ')} (final ${row.status}, ${row.ms}ms)`);
  printGroup(`Slow links (≥${SLOW_MS}ms)`, slow, row =>
    `${row.status || 'ERR'} ${row.url} (${row.ms}ms)`);
  console.log(`\nSummary: ${links.length} checked; ${broken.length} broken/inaccessible; ${requestErrors.length} request errors; ${rateLimited.length} rate limited; ${redirected.length} redirected; ${slow.length} slow.`);
  console.log(`Skipped URL occurrences: ${[...skipped].map(([reason, count]) => `${reason} ${count}`).join(', ') || 'none'}`);
  if (broken.length || requestErrors.length || rateLimited.length) process.exitCode = 1;
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
