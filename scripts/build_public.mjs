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
import { buildSeoPages } from './build_seo_pages.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public');
const SITE = (process.env.SITE_URL || '').replace(/\/+$/, '');

// 공개할 것: 이 목록에 없는 파일은 올라가지 않는다
const PAGES = ['shell.html', 'index.html', 'about.html', 'privacy.html', 'contact.html', 'terms.html', 'refund.html', 'security.html'];
const FILES = ['manifest.json', 'sw.js', 'classics_data_generation_prompt.md'];   // 규격 파일은 '정보 추가'가 불러 쓴다
const DIRS = [
  ['data', /\.(js|json)$/i, /(^|\/)\.|\.tmp\.js$/],          // 원문 데이터. 숨김 파일(.cost-ledger 등)·임시 파일 제외
  ['img', /\.(jpe?g|png|webp|svg|gif|ico|js)$/i, null],
  ['i18n', /\.js$/i, null],                                 // 화면 문구 사전(i18n/<언어>.js). keys.json·<언어>.json 은 원본이라 올리지 않는다     // 그림과 covers.js. img/ 안의 .py 등은 제외
];
// 색인할 주소(Cloudflare Pages 는 .html 을 뗀 주소로 보낸다). 초안 약관 3종은 noindex 라 넣지 않는다
const INDEXED = ['shell', 'about', 'privacy', 'contact'];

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

// 정적 SEO 페이지(/library/, /<작품>/, /<작품>/<권>/). 앱 화면의 canonical 이 이 주소를 가리킨다
const seo = buildSeoPages({ root: ROOT, out: OUT, site: SITE });
console.log(`정적 페이지 ${seo.pages}개 (${(seo.bytes / 1e6).toFixed(1)}MB), 그중 원문만 있는 장 ${seo.thin}개`);

// canonical: 자리표시 도메인을 실제 도메인으로. 앱의 작품·권 화면은 위 정적 주소를 canonical 로 쓴다(sj-route-js 의 SITE)
if (SITE) {
  const fix = (f, from, to) => { const p = path.join(OUT, f); const s = fs.readFileSync(p, 'utf8'); if (!s.includes(from)) { console.warn('canonical 못 찾음:', f); return; } fs.writeFileSync(p, s.replace(from, to)); };
  fix('shell.html', 'href="https://YOUR-DOMAIN.example/shell.html"', `href="${SITE}/shell"`);
  fix('index.html', 'rel="canonical" href="shell.html"', `rel="canonical" href="${SITE}/shell"`);
  fix('shell.html', "var SITE = 'https://YOUR-DOMAIN.example';", `var SITE = '${SITE}';`);
  const today = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + INDEXED.concat(seo.urls).map(u => `  <url><loc>${SITE}/${u}</loc><lastmod>${today}</lastmod></url>`).join('\n') + '\n</urlset>\n');
} else {
  console.warn('SITE_URL 이 없어 canonical·sitemap.xml 을 만들지 않았습니다.');
}
fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\n' + (SITE ? `\nSitemap: ${SITE}/sitemap.xml\n` : ''));

console.log(`public/ 에 파일 ${n}개${SITE ? ' + robots.txt·sitemap.xml (' + SITE + ')' : ' + robots.txt'}`);
