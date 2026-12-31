// 앱에 담을 웹 파일을 mobile/www 에 모은다: 웹사이트 빌드(scripts/build_public.mjs)를 그대로 돌린 뒤
// 검색 유입용 정적 페이지는 빼고, 앱 전용 화면 조정(src/)을 앱용 shell.html 에만 넣는다. 웹 코드는 고치지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PUB = path.join(ROOT, 'public');
const OUT = path.join(HERE, 'www');

// SITE_URL 을 비워 sitemap·canonical 을 만들지 않는다. GITHUB_SHA 와 상관없이 새 버전 확인은 아래에서 끈다
execFileSync(process.execPath, ['scripts/build_public.mjs'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, SITE_URL: '' } });

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'app'), { recursive: true });
const copy = (rel, to = rel) => fs.cpSync(path.join(PUB, rel), path.join(OUT, to), { recursive: true });

for (const d of ['data', 'img', 'i18n', 'fonts', 'licenses']) copy(d);
for (const f of fs.readdirSync(PUB)) if (/\.(html|json|ico|css|md|svg|png)$/.test(f) && f !== 'version.json') copy(f);
for (const e of fs.readdirSync(PUB, { withFileTypes: true })) {   // 정책 페이지 언어판(/en/about.html 등)만
  if (!e.isDirectory()) continue;
  for (const p of ['about', 'privacy', 'contact', 'terms', 'refund', 'security']) {
    const rel = `${e.name}/${p}.html`;
    if (fs.existsSync(path.join(PUB, rel))) { fs.mkdirSync(path.join(OUT, e.name), { recursive: true }); copy(rel); }
  }
}

const vendor = {
  'capacitor.js': '@capacitor/core/dist/capacitor.js',
  'synapse.js': '@capacitor/synapse/dist/synapse.js',
  'plugin-app.js': '@capacitor/app/dist/plugin.js',
  'plugin-browser.js': '@capacitor/browser/dist/plugin.js',
  'plugin-filesystem.js': '@capacitor/filesystem/dist/plugin.js',
  'plugin-share.js': '@capacitor/share/dist/plugin.js',
};
for (const [to, from] of Object.entries(vendor)) fs.copyFileSync(path.join(HERE, 'node_modules', from), path.join(OUT, 'app', to));
// 파일 플러그인의 브라우저 묶음은 전역 이름 synapse 를 기다리는데 synapse 묶음은 outsystemsSynapse 로 내보낸다
fs.appendFileSync(path.join(OUT, 'app', 'synapse.js'), '\nwindow.synapse = window.outsystemsSynapse;\n');
for (const f of ['app.css', 'app.js', 'early.js']) fs.copyFileSync(path.join(HERE, 'src', f), path.join(OUT, 'app', f));

// 로그인·동기화 서버. 지금은 브랜치 미리보기(시험 DB). 서버 변경을 운영에 올린 뒤에는 APP_SERVER=https://unstolenclassics.com 으로 만든다
const SERVER = (process.env.APP_SERVER || 'https://app-phone-trial-classicstudytool.hyuntaks.workers.dev').replace(/\/+$/, '');
const TEST = /\.workers\.dev$/.test(new URL(SERVER).hostname);
fs.writeFileSync(path.join(OUT, 'app', 'config.js'), `window.__SJ_SERVER=${JSON.stringify(SERVER)};window.__SJ_TEST_LOGIN=${TEST};\n`);
console.log('로그인 서버: ' + SERVER);

const shellPath = path.join(OUT, 'shell.html');
let shell = fs.readFileSync(shellPath, 'utf8');
// 앱은 version.json 새 버전 확인을 하지 않는다(파일이 앱 안에 있음)
shell = shell.replace(/window\.__SJ_BUILD='[^']*'/, "window.__SJ_BUILD='dev'");
const headAt = shell.indexOf('<meta name="viewport"');
if (headAt < 0) throw new Error('shell.html 에서 viewport 자리를 찾지 못했습니다');
shell = shell.slice(0, headAt) + '<script src="app/config.js"></script>\n<script src="app/early.js"></script>\n' + shell.slice(headAt);
const tail = ['capacitor', 'synapse', 'plugin-app', 'plugin-browser', 'plugin-filesystem', 'plugin-share', 'app'].map((n) => `<script src="app/${n}.js"></script>`).join('\n');
const bodyAt = shell.lastIndexOf('</body>');
if (bodyAt < 0) throw new Error('shell.html 에 </body> 가 없습니다');
shell = shell.slice(0, bodyAt) + '<link rel="stylesheet" href="app/app.css">\n' + tail + '\n' + shell.slice(bodyAt);
fs.writeFileSync(shellPath, shell);
fs.writeFileSync(path.join(OUT, 'index.html'), shell);   // 첫 화면 = 앱 화면(리다이렉트 없이)

const size = (function sum(d) { return fs.readdirSync(d, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? sum(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0); })(OUT);
console.log(`mobile/www: ${(size / 1e6).toFixed(0)}MB`);
