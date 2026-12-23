// 공개 배포 폴더 만들기: 사이트에 필요한 파일만 public/ 에 모으고 robots.txt·sitemap.xml 을 만든다.
// 저장소 전체를 그대로 올리면 BUSINESS.md·CLAUDE.md·scripts/ 같은 내부 파일이 주소만 알면 열리고 색인된다.
//
//   SITE_URL=https://example.com node scripts/build_public.mjs
//
// Cloudflare Pages 설정: 빌드 명령 `node scripts/build_public.mjs`, 출력 디렉터리 `public`,
// 환경 변수 SITE_URL = 실제 도메인(끝에 / 없이). SITE_URL 이 없으면 canonical·sitemap 은 만들지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { buildSeoPages } from './build_seo_pages.mjs';
import { CSP } from './csp.mjs';
import { buildSearchIndex } from './build_search_index.mjs';
import { translatePage, POLICY_PAGES } from './i18n_harvest_pages.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public');
const SITE = (process.env.SITE_URL || '').replace(/\/+$/, '');

// 공개할 것: 이 목록에 없는 파일은 올라가지 않는다
const PAGES = ['shell.html', 'index.html', 'about.html', 'privacy.html', 'contact.html', 'terms.html', 'refund.html', 'security.html', 'pricing.html'];
const FILES = ['manifest.json', 'favicon.ico', 'sw.js', 'classics_data_generation_prompt.md', 'policy.css', 'licenses/OpenCC-LICENSE.txt'];   // OpenCC 라이선스 전문: 간체·번체 검색표(data/zh-fold.js)가 Apache 2.0 이라 같이 올린다   // policy.css: 정책 페이지 공통 스타일   // 규격 파일은 '정보 추가'가 불러 쓴다
const DIRS = [
  ['data', /\.(js|json)$/i, /(^|\/)\.|\.tmp\.js$|\/_search\.js$/],   // 원문 데이터. 숨김 파일(.cost-ledger 등)·임시 파일·로컬 검색 색인 제외(색인은 아래에서 새로 만든다)
  ['img', /\.(jpe?g|png|webp|svg|gif|ico|js)$/i, null],
  ['i18n', /\.js$/i, null],
  ['fonts', /\.(woff2|css|txt)$/i, null],                   // 직접 올린 글꼴(scripts/fetch_fonts.mjs). OFL.txt 도 같이 올린다(OFL 조건)                                 // 화면 문구 사전(i18n/<언어>.js). keys.json·<언어>.json·pages/ 는 원본이라 올리지 않는다
];
// 색인할 주소(Cloudflare Pages 는 .html 을 뗀 주소로 보낸다). 초안 약관 3종은 noindex 라 넣지 않는다
const INDEXED = ['about', 'privacy', 'contact'];   // 첫 화면('/')·언어별 첫 화면은 buildSeoPages 가 만들어 seo.urls 로 들어온다(2026-12-23)

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

let n = 0;
const copy = (rel) => { const d = path.join(OUT, rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(path.join(ROOT, rel), d); n++; };
for (const f of [...PAGES, ...FILES]) { if (fs.existsSync(path.join(ROOT, f))) copy(f); else console.warn('없음:', f); }
for (const [dir, ok, skip] of DIRS) {
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      const r = rel + '/' + e.name;
      if (e.isDirectory()) { if (!e.name.startsWith('.') && e.name !== '__pycache__') walk(r); continue; }
      if (ok.test(e.name) && !(skip && skip.test(r))) copy(r);
    }
  })(dir);
}

// 정책 페이지 언어판: /en/about.html 등. 문구는 i18n/pages/<언어>.json(문단 단위), 없으면 앱 사전 i18n/<언어>.json 에서 찾는다.
// 사전을 고치려면 node scripts/i18n_harvest_pages.mjs 로 키를 다시 모은 뒤 빠진 문단을 9개 언어에 채운다
// [사전 언어, 폴더, CC 라이선스 해설 언어]. 폴더 이름은 build_seo_pages.mjs·shell.html(sj-i18n-js 의 PDIR)과 같아야 한다
const PLANGS = [['en', 'en', 'en'], ['zh-Hans', 'zh', 'zh-hans'], ['zh-Hant', 'zh-hant', 'zh-hant'], ['es', 'es', 'es'], ['pt', 'pt', 'pt'], ['ru', 'ru', 'ru'], ['de', 'de', 'de'], ['fr', 'fr', 'fr'], ['it', 'it', 'it']];
const POLICY_INDEXED = ['about', 'privacy', 'contact'];   // 나머지(약관 초안 3종)는 noindex
const policyUrls = [], policyMiss = new Set();
const alt = (name) => !SITE ? '' : ['<link rel="alternate" hreflang="ko" href="' + SITE + '/' + name + '">']
  .concat(PLANGS.map(([ui, dir]) => `<link rel="alternate" hreflang="${ui}" href="${SITE}/${dir}/${name}">`), [`<link rel="alternate" hreflang="x-default" href="${SITE}/en/${name}">`]).join('\n');
for (const f of POLICY_PAGES) {
  const name = f.replace(/\.html$/, ''), idx = POLICY_INDEXED.includes(name), src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const head = (dir) => !(SITE && idx) ? '' : `<link rel="canonical" href="${SITE}/${dir ? dir + '/' : ''}${name}">\n` + alt(name) + '\n';
  if (head('')) { const p = path.join(OUT, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('</head>', head('') + '</head>')); }
  for (const [ui, dir, cc] of PLANGS) {
    const D = { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', ui + '.json'), 'utf8')), ...JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'pages', ui + '.json'), 'utf8')) };
    let s = translatePage(src, D, policyMiss)
      .replace('<html lang="ko"', `<html lang="${ui}"`)
      .replace('href="policy.css"', 'href="../policy.css"').replace('href="fonts/ui.css"', 'href="../fonts/ui.css"')
      .replace(/href="shell\.html"/g, `href="../shell.html?lang=${ui}"`)
      .replace(/deed\.ko"/g, `deed.${cc}"`)
      .replace('<script src="img/covers/covers.js"></script>', `<script>window.UI_LANG=${JSON.stringify(ui)}</script><script src="../i18n/${ui}.js"></script><script src="../img/covers/covers.js"></script>`)
      .replace(/(src|href)="img\/(?!covers\/covers\.js)/g, '$1="../img/')
      .replace('</head>', head(dir) + '</head>');
    if (/[가-힣]/.test(s.replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, ''))) policyMiss.add(`${dir}/${f}: 한국어 남음`);
    fs.mkdirSync(path.join(OUT, dir), { recursive: true });
    fs.writeFileSync(path.join(OUT, dir, f), s);
    if (idx) policyUrls.push(`${dir}/${name}`);
  }
}
console.log(`정책 페이지 언어판 ${PLANGS.length * POLICY_PAGES.length}개` + (policyMiss.size ? ` — 번역 없는 문구 ${policyMiss.size}개: ` + [...policyMiss].slice(0, 8).join(' | ') : ''));

// 정적 SEO 페이지(/library/, /<작품>/, /<작품>/<권>/). 앱 화면의 canonical 이 이 주소를 가리킨다
// 빠른 검색 색인: 작품마다 data/<언어>/<작품>/_search.js (앱은 원문 대신 이것만 읽는다)
n += buildSearchIndex({ root: ROOT, out: OUT }).works;

const seo = buildSeoPages({ root: ROOT, out: OUT, site: SITE });
console.log(`정적 페이지 ${seo.pages}개 (${(seo.bytes / 1e6).toFixed(1)}MB), 그중 원문만 있는 장 ${seo.thin}개`);
console.log("  언어별: " + Object.entries(seo.perLang).map(([l, c]) => l + " " + c).join(" · "));
if (seo.mixed.length) console.warn(`  한국어가 섞인 다른 언어 페이지 ${seo.mixed.length}개: ` + seo.mixed.slice(0, 10).join(", "));

// canonical: 자리표시 도메인을 실제 도메인으로. 앱의 작품·권 화면은 위 정적 주소를 canonical 로 쓴다(sj-route-js 의 SITE)
if (SITE) {
  const fix = (f, from, to) => { const p = path.join(OUT, f); const s = fs.readFileSync(p, 'utf8'); if (!s.includes(from)) { console.warn('canonical 못 찾음:', f); return; } fs.writeFileSync(p, s.replace(from, to)); };
  fix('shell.html', 'href="https://YOUR-DOMAIN.example/shell.html"', `href="${SITE}/"`);   // 앱 주소(/shell)는 첫 화면('/')으로 합친다
  fix('shell.html', "var SITE = 'https://YOUR-DOMAIN.example';", `var SITE = '${SITE}';`);
  fix('shell.html', 'content="https://YOUR-DOMAIN.example/img/og-image.png"', `content="${SITE}/img/og-image.png"`);
  // 사이트맵 3단: sitemap.xml(색인 파일) → sitemap-core.xml(앱·정책·작품 목록·작품 페이지·각 작품 첫 장) + sitemap-chapters.xml(나머지 장).
  // 실제로 만든 정적 페이지만 넣는다. '/'(index.html)는 shell 로 넘기는 페이지라 넣지 않고 /shell 을 넣는다(넘기는 주소는 Search Console 에서 오류로 잡힘)
  // lastmod = 그 주소를 만든 원본 파일의 마지막 커밋 날짜(배포 날짜가 아님). 구글은 매번 바뀌는 날짜를 믿지 않는다(2026-12-21).
  // 장 = 장 데이터 파일(+ 그 언어 행 번역), 작품 = 그 작품 장들 중 가장 늦은 날, 목록·학습 = 전체 중 가장 늦은 날, 앱·정책 = 그 html(+ 문단 사전).
  // 이력이 얕으면(fetch-depth 1) 날짜를 알 수 없으니 lastmod 를 아예 뺀다
  const GITDATE = new Map();
  try {
    // Cloudflare Pages 는 얕게 받아 오므로 먼저 이력을 더 받아 본다(실패하면 lastmod 생략)
    if (execSync('git rev-parse --is-shallow-repository', { cwd: ROOT }).toString().trim() === 'true') {
      try { execSync('git fetch --unshallow --quiet', { cwd: ROOT, timeout: 120000, stdio: 'ignore' }); console.log('git 이력을 전부 받았습니다(사이트맵 lastmod 용)'); }
      catch (e) { console.warn('git 이력 받기 실패:', e.message.split('\n')[0]); }
    }
    if (execSync('git rev-parse --is-shallow-repository', { cwd: ROOT }).toString().trim() === 'false') {
      let d; for (const l of execSync('git log --format=@%cs --name-only --no-renames', { cwd: ROOT, maxBuffer: 1 << 30 }).toString().split('\n')) {
        if (l.startsWith('@')) d = l.slice(1); else if (l && !GITDATE.has(l)) GITDATE.set(l, d);
      }
    } else console.warn('git 이력이 얕아 사이트맵 lastmod 를 뺍니다(pages.yml 의 fetch-depth: 0 확인)');
  } catch (e) { console.warn('git 날짜 읽기 실패, lastmod 생략:', e.message); }
  const maxD = (...xs) => xs.filter(Boolean).sort().pop() || '';
  const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'catalog.json'), 'utf8'));
  const UI_OF = Object.fromEntries(PLANGS.map(p => [p[1], p[0]]));
  const chDate = (c, ui) => maxD(GITDATE.get(fs.existsSync(path.join(ROOT, c.file)) ? c.file : c.bundle), ui ? GITDATE.get(`data/trans/${ui}/${path.basename(c.file)}`) : '');   // 장 파일이 없으면 책 묶음
  const workDate = {}, chapDate = {};
  for (const c of CAT.chapters) for (const ui of ['', ...PLANGS.map(p => p[0])]) {
    const d = chDate(c, ui); chapDate[`${ui}|${c.key}/${c.book}`] = d; workDate[`${ui}|${c.key}`] = maxD(workDate[`${ui}|${c.key}`], d);
  }
  const allDate = maxD(...Object.values(workDate));
  const lastmodOf = u => {
    const seg = u.replace(/\/$/, '').split('/'); const ui = UI_OF[seg[0]] ? UI_OF[seg.shift()] : '', r = seg.join('/');
    if (seg.length === 2 && /^\d+$/.test(seg[1])) return chapDate[`${ui}|${r}`] || '';
    if (seg.length === 1 && workDate[`${ui}|${r}`] !== undefined) return workDate[`${ui}|${r}`];
    if (r === '' || r === 'library' || seg[0] === 'learn') return allDate;
    if (fs.existsSync(path.join(ROOT, r + '.html'))) return maxD(GITDATE.get(r + '.html'), ui ? GITDATE.get(`i18n/pages/${ui}.json`) : '');
    return '';
  };
  const DIRSET = new Set(PLANGS.map(p => p[1]));
  const chap = u => { const seg = u.replace(/\/$/, '').split('/'); if (DIRSET.has(seg[0])) seg.shift(); return seg.length === 2 && /^\d+$/.test(seg[1]) ? { k: u.slice(0, u.length - seg.join('/').length - 1) + seg[0], n: +seg[1] } : null; };
  const first = {};
  for (const u of seo.urls) { const c = chap(u); if (c && (first[c.k] == null || c.n < first[c.k])) first[c.k] = c.n; }
  const core = [...INDEXED, ...policyUrls], rest = [];
  // /<언어>/learn/<독자층>/ (en·ko 빼고)은 아래 _redirects 의 /<언어>/:work/:n 규칙에 가려 앱으로 302 되므로 사이트맵에 넣지 않는다(200 이 아닌 주소는 사이트맵에 두지 않는다)
  const shadowed = u => PLANGS.some(([, d]) => d !== 'en' && u.startsWith(d + '/learn/'));
  for (const u of seo.urls.filter(u => !shadowed(u))) { const c = chap(u); (!c || c.n === first[c.k] ? core : rest).push(u); }
  const urlset = list => '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + list.map(u => { const d = lastmodOf(u); return `  <url><loc>${SITE}/${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`; }).join('\n') + '\n</urlset>\n';
  fs.writeFileSync(path.join(OUT, 'sitemap-core.xml'), urlset(core));
  fs.writeFileSync(path.join(OUT, 'sitemap-chapters.xml'), urlset(rest));
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + [['sitemap-core.xml', core], ['sitemap-chapters.xml', rest]].map(([f, l]) => { const d = maxD(...l.map(lastmodOf)); return `  <sitemap><loc>${SITE}/${f}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</sitemap>`; }).join('\n') + '\n</sitemapindex>\n');
  console.log(`사이트맵: core ${core.length}개 · chapters ${rest.length}개 (sitemap.xml 은 둘을 가리키는 색인)`);
} else {
  console.warn('SITE_URL 이 없어 canonical·sitemap.xml 을 만들지 않았습니다.');
}
// _redirects(Cloudflare 정적 파일 규칙): 장 단위 정적 페이지가 없는 8개 언어의 /<언어>/<작품>/<권>/ 은 그 언어 앱의 같은 권으로 보낸다(302, 사이트맵에는 없음).
// 한국어는 뿌리 경로라 /ko/... 로 들어오면 뿌리로 옮긴다. 정적 파일 전체를 shell.html 로 받는 SPA 방식(/* /shell.html 200)은 쓰지 않는다:
// shell.html 의 상대 경로(data/·i18n/·img/)가 깊은 주소에서 깨지고, 없는 주소가 모두 200 이 되어 Search Console 에 '소프트 404' 로 잡힌다
const FULL_DIRS = new Set(['en']);
// 자동 요청 파일 별칭(2026-12-23): 아이폰 사파리·메신저 링크 미리보기·구형 브라우저가 <link> 와 상관없이 뿌리에서 찾는 파일. 404 가 쌓이지 않게 같은 파일을 뿌리에도 둔다
for (const a of ['apple-touch-icon.png', 'apple-touch-icon-precomposed.png', 'apple-touch-icon-120x120.png', 'apple-touch-icon-180x180.png']) fs.copyFileSync(path.join(ROOT, 'img/apple-touch-icon.png'), path.join(OUT, a));
fs.copyFileSync(path.join(ROOT, 'img/favicon-32.png'), path.join(OUT, 'favicon-32.png'));
fs.copyFileSync(path.join(ROOT, 'img/favicon.svg'), path.join(OUT, 'favicon.svg'));
fs.copyFileSync(path.join(ROOT, 'manifest.json'), path.join(OUT, 'manifest.webmanifest'));
fs.writeFileSync(path.join(OUT, 'browserconfig.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<browserconfig><msapplication><tile><square150x150logo src="/img/icon-192.png"/><TileColor>#1b1a18</TileColor></tile></msapplication></browserconfig>\n');
// 언어 폴더 밑으로 잘못 풀린 에셋 경로(/it/img/…)는 뿌리의 같은 파일로 보낸다. 아래 /<언어>/:work/:n 규칙보다 앞에 둔다(그 규칙이 에셋 경로까지 삼켜 앱으로 302 하던 것)
const assetRules = PLANGS.map(([, dir]) => ['img', 'fonts', 'data', 'i18n'].map(d => `/${dir}/${d}/* /${d}/:splat 301`).join('\n')).join('\n');
// /<언어>/learn (끝에 learn 만) 은 서재 목록으로
const learnRules = PLANGS.map(([, dir]) => `/${dir}/learn /${dir}/library/ 301\n/${dir}/learn/ /${dir}/library/ 301`).join('\n') + '\n/learn /library/ 301\n/learn/ /library/ 301';
fs.writeFileSync(path.join(OUT, '_redirects'), '/ko/* /:splat 301\n' + assetRules + '\n' + learnRules + '\n'
  + PLANGS.filter(([, dir]) => !FULL_DIRS.has(dir)).map(([ui, dir]) => `/${dir}/:work/:n/ /shell.html?lang=${ui}#/:work/:n 302\n/${dir}/:work/:n /shell.html?lang=${ui}#/:work/:n 302`).join('\n') + '\n');
// _headers(Cloudflare): 기본 보안 응답 헤더(docs/security-review.md '낮음' 항목). CSP 는 scripts/csp.mjs 한 곳에서 정한다(인라인 스크립트가 많아 'unsafe-inline' 은 남기고 나가는 길을 좁힘)
fs.writeFileSync(path.join(OUT, '_headers'), '/*\n  Cache-Control: no-cache\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: SAMEORIGIN\n  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()\n  Content-Security-Policy: ' + CSP + '\n/version.json\n  Cache-Control: no-store\n/fonts/*.woff2\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n');   // 글꼴 조각 이름은 내용이 바뀌면 바뀐다
// 새 버전 알림: shell.html 의 __SJ_BUILD 와 version.json 에 같은 값을 넣는다(sj-version-js 가 둘을 비교해 예전 화면이면 새로고침).
{
  let BUILD = (process.env.GITHUB_SHA || '').slice(0, 12);
  if (!BUILD) { try { BUILD = execSync('git rev-parse --short=12 HEAD', { cwd: ROOT }).toString().trim(); } catch (e) {} }
  if (!BUILD) BUILD = String(Date.now());
  BUILD += '-' + Date.now().toString(36);
  const sp = path.join(OUT, 'shell.html'), sh = fs.readFileSync(sp, 'utf8');
  if (!sh.includes("window.__SJ_BUILD='dev'")) { console.error('shell.html 에 __SJ_BUILD 자리가 없습니다'); process.exitCode = 1; }
  fs.writeFileSync(sp, sh.replace("window.__SJ_BUILD='dev'", `window.__SJ_BUILD='${BUILD}'`));
  fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify({ v: BUILD }) + '\n');
  console.log('빌드 번호 ' + BUILD);
}
fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\n\n# 백링크·사이트 감사 봇: 검색 순위와 무관하고 요청만 늘린다(2026-12-23)\nUser-agent: SemrushBot\nDisallow: /\n\nUser-agent: SERankingBacklinksBot\nDisallow: /\n' + (SITE ? `\nSitemap: ${SITE}/sitemap.xml\n` : ''));

// Cloudflare 무료 플랜: 배포 1회 파일 20,000개까지
const total = (function count(d) { return fs.readdirSync(d, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0); })(OUT);
console.log(`public/ 전체 파일 ${total}개 (Cloudflare 무료 한도 20,000)`);
if (total > 20000) { console.error("파일 수가 Cloudflare 무료 한도를 넘었습니다"); process.exitCode = 1; }
console.log(`public/ 에 복사한 파일 ${n}개${SITE ? ' + robots.txt·sitemap.xml (' + SITE + ')' : ' + robots.txt'}`);
