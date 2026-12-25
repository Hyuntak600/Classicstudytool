#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const SITEMAP_DIR = path.resolve(process.argv[2] || path.join(ROOT, 'public'));
const OUTPUT = path.join(ROOT, 'docs', 'sitemap-check.md');
const LANG_DIRS = ['en', 'zh', 'zh-hant', 'es', 'pt', 'ru', 'de', 'fr', 'it'];
const SPECIAL_PAGES = new Set(['ko', 'library', 'shell', 'about', 'privacy', 'contact', 'terms', 'refund', 'security']);
const fileCache = new Map();
const catalog = JSON.parse(fs.readFileSync(path.join(DATA, 'catalog.json'), 'utf8'));

function loadFile(file) {
  if (fileCache.has(file)) return fileCache.get(file);
  const win = { __RAW_CHAPTER_DATA: {} };
  new Function('window', fs.readFileSync(file, 'utf8'))(win);
  fileCache.set(file, win.__RAW_CHAPTER_DATA);
  return win.__RAW_CHAPTER_DATA;
}

function lineNumber(ref) {
  const match = /(\d+)\s*$/.exec(ref || '');
  return match ? Number(match[1]) : 0;
}

function chapterRows(chapter) {
  const file = chapter.file ? path.join(ROOT, chapter.file) : null;
  const fileData = file && fs.existsSync(file) ? loadFile(file) : null;
  const delta = !!(fileData && fileData['delta:' + chapter.id]);
  let rows = fileData && fileData[chapter.id];

  if ((!Array.isArray(rows) || delta) && chapter.bundle) {
    const bundle = path.join(ROOT, chapter.bundle);
    if (fs.existsSync(bundle)) {
      const base = loadFile(bundle)[chapter.id];
      if (Array.isArray(base) && delta && Array.isArray(rows)) {
        const merged = new Map(base.map(row => [row.ref, row]));
        rows.forEach(row => merged.set(row.ref, row));
        rows = [...merged.values()].sort((a, b) => lineNumber(a.ref) - lineNumber(b.ref));
      } else if (!Array.isArray(rows)) {
        rows = base;
      }
    }
  }
  return Array.isArray(rows) ? rows.filter(row => row && Array.isArray(row.words) && row.words.length) : [];
}

function xmlDecode(value) {
  return value.replace(/&(?:amp|lt|gt|quot|apos);/g, entity => ({
    '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'"
  })[entity]);
}

function locations(file) {
  if (!fs.existsSync(file)) throw new Error('사이트맵 파일을 찾을 수 없습니다: ' + path.relative(ROOT, file));
  const xml = fs.readFileSync(file, 'utf8');
  if (!/<(?:urlset|sitemapindex)\b/.test(xml)) throw new Error('사이트맵 XML 형식이 아닙니다: ' + path.relative(ROOT, file));
  return [...xml.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/g)].map(match => xmlDecode(match[1]));
}

function sitemapFiles() {
  const index = path.join(SITEMAP_DIR, 'sitemap.xml');
  if (!fs.existsSync(index)) {
    return ['sitemap-core.xml', 'sitemap-chapters.xml'].map(name => ({
      name,
      file: path.join(SITEMAP_DIR, name),
      urls: locations(path.join(SITEMAP_DIR, name))
    }));
  }

  const xml = fs.readFileSync(index, 'utf8');
  if (/<sitemapindex\b/.test(xml)) {
    return locations(index).map(location => {
      const url = new URL(location);
      const name = path.posix.basename(url.pathname);
      if (!name || name === '.' || name === '..') throw new Error('잘못된 사이트맵 하위 주소: ' + location);
      const file = path.join(SITEMAP_DIR, name);
      return { name, file, urls: locations(file) };
    });
  }
  return [{ name: 'sitemap.xml', file: index, urls: locations(index) }];
}

function normalizePath(pathname, basePath) {
  let route = decodeURIComponent(pathname);
  if (basePath && basePath !== '/' && route.startsWith(basePath)) route = route.slice(basePath.length);
  return '/' + route.split('/').filter(Boolean).join('/') + (route.split('/').filter(Boolean).length ? '/' : '');
}

function routeParts(route) {
  const parts = route.split('/').filter(Boolean);
  let languageDir = '';
  if (LANG_DIRS.includes(parts[0])) languageDir = parts.shift();
  return { languageDir, parts };
}

const worksWithRows = new Set();
const validChapterIds = new Set();
let chapterDataCount = 0;
for (const chapter of catalog.chapters) {
  if (!chapterRows(chapter).length) continue;
  chapterDataCount++;
  worksWithRows.add(chapter.key);
  validChapterIds.add(chapter.key + ':' + chapter.book);
}

const sitemapSets = sitemapFiles();
const indexFile = path.join(SITEMAP_DIR, 'sitemap.xml');
const sitemapIndexUrl = fs.existsSync(indexFile) ? locations(indexFile) : [];
const firstSitemapLocation = sitemapIndexUrl.length ? new URL(sitemapIndexUrl[0]) : null;
const basePath = firstSitemapLocation
  ? firstSitemapLocation.pathname.slice(0, firstSitemapLocation.pathname.lastIndexOf('/') + 1)
  : '/';

const entries = sitemapSets.flatMap(sitemap => sitemap.urls.map(url => ({ url, sitemap: sitemap.name })));
if (!entries.length) throw new Error('사이트맵에서 페이지 주소를 찾지 못했습니다: ' + SITEMAP_DIR);

const expectedPaths = new Set();
const workRoutes = new Map();
for (const key of worksWithRows) {
  const routes = ['/' + key + '/'].concat(LANG_DIRS.map(dir => '/' + dir + '/' + key + '/'));
  workRoutes.set(key, routes);
  routes.forEach(route => expectedPaths.add(route));
}
for (const chapter of catalog.chapters) {
  if (!validChapterIds.has(chapter.key + ':' + chapter.book)) continue;
  expectedPaths.add('/' + chapter.key + '/' + chapter.book + '/');
  expectedPaths.add('/en/' + chapter.key + '/' + chapter.book + '/');
}

const actualPaths = new Set();
const duplicateMap = new Map();
const dangling = new Map();
for (const entry of entries) {
  const url = new URL(entry.url);
  const route = normalizePath(url.pathname, basePath);
  actualPaths.add(route);
  if (!duplicateMap.has(route)) duplicateMap.set(route, []);
  duplicateMap.get(route).push(entry);

  const { languageDir, parts } = routeParts(route);
  if (parts.length === 1) {
    const key = parts[0];
    if (catalog.works[key] && !worksWithRows.has(key)) {
      dangling.set(route, '작품 카탈로그 항목에 실제 원문 행이 없음');
    } else if (languageDir && catalog.works[key] && !workRoutes.get(key)?.includes(route)) {
      dangling.set(route, '지원하지 않는 작품 언어 경로');
    } else if (languageDir && !catalog.works[key] && !SPECIAL_PAGES.has(key)) {
      dangling.set(route, '카탈로그에 없는 작품 경로');
    } else if (!languageDir && !catalog.works[key] && !SPECIAL_PAGES.has(key) && !key.includes('.')) {
      dangling.set(route, '카탈로그에 없는 작품 경로');
    }
  } else if (parts.length === 2 && /^\d+$/.test(parts[1])) {
    const key = parts[0], book = Number(parts[1]);
    if (!catalog.works[key] || !validChapterIds.has(key + ':' + book)) {
      dangling.set(route, '실제 원문 행이 없는 작품·권/장 경로');
    } else if (languageDir && languageDir !== 'en') {
      dangling.set(route, '권·장 페이지가 생성되지 않는 언어 경로');
    }
  }
}

const missing = [...expectedPaths].filter(route => !actualPaths.has(route)).sort();
const duplicates = [...duplicateMap.entries()].filter(([, values]) => values.length > 1);
const danglingRoutes = [...dangling.entries()].sort((a, b) => a[0].localeCompare(b[0]));
const workCount = worksWithRows.size;
const expectedChapterRoutes = chapterDataCount * 2;
const pageUrls = entries.length;
const lines = [
  '# 사이트맵 점검',
  '',
  '`node scripts/check-sitemap.mjs [사이트맵 폴더]`로 `data/catalog.json`·원문 데이터와 사이트맵 주소를 비교했습니다. 기본 폴더는 `public/`입니다.',
  '',
  '- 카탈로그: 작품 ' + Object.keys(catalog.works).length.toLocaleString('ko') + '개, 권·장 ' + catalog.chapters.length.toLocaleString('ko') + '개.',
  '- 실제 원문 행이 있는 장: ' + chapterDataCount.toLocaleString('ko') + '개, 해당 작품: ' + workCount.toLocaleString('ko') + '개.',
  '- 예상 주소: 작품 페이지 ' + (workCount * 10).toLocaleString('ko') + '개(10개 언어), 권·장 페이지 ' + expectedChapterRoutes.toLocaleString('ko') + '개(한국어·영어).',
  '- 사이트맵 페이지 주소: ' + pageUrls.toLocaleString('ko') + '개. 주소 중복 ' + duplicates.length.toLocaleString('ko') + '개, 데이터가 없는 경로 ' + danglingRoutes.length.toLocaleString('ko') + '개, 누락 주소 ' + missing.length.toLocaleString('ko') + '개.',
  '',
  '## 누락된 페이지',
  ''
];

if (missing.length) {
  lines.push('| 경로 |');
  lines.push('|---|');
  missing.forEach(route => lines.push('| `' + route + '` |'));
} else {
  lines.push('누락된 작품·권/장 페이지가 없습니다.');
}

lines.push('', '## 데이터가 없는 페이지로 연결되는 주소', '');
if (danglingRoutes.length) {
  lines.push('| 경로 | 사유 |');
  lines.push('|---|---|');
  danglingRoutes.forEach(([route, reason]) => lines.push('| `' + route + '` | ' + reason + ' |'));
} else {
  lines.push('실제 원문 데이터가 없는 작품·권/장 주소가 없습니다.');
}

lines.push('', '## 중복 주소', '');
if (duplicates.length) {
  lines.push('| 경로 | 출현 수 | 사이트맵 |');
  lines.push('|---|---:|---|');
  duplicates.forEach(([route, values]) => lines.push('| `' + route + '` | ' + values.length + ' | ' + [...new Set(values.map(value => value.sitemap))].join(', ') + ' |'));
} else {
  lines.push('중복 주소가 없습니다.');
}

fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
fs.writeFileSync(OUTPUT, lines.join('\n') + '\n', 'utf8');
console.log('Wrote ' + path.relative(ROOT, OUTPUT) + ': ' + pageUrls + ' sitemap URLs, ' + missing.length + ' missing, ' + danglingRoutes.length + ' dangling, ' + duplicates.length + ' duplicates.');
