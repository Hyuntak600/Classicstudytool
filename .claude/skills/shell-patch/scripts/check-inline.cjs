// shell.html 인라인 <script>를 하나씩 node --check 한다. HTML 주석 속 "<script>" 글자, JSON·템플릿 블록은 건너뛴다.
// 사용: node check-inline.cjs [shell.html]   → 마지막 줄이 "오류 0"이어야 한다
const fs = require('fs'), os = require('os'), path = require('path'); const { execFileSync } = require('child_process');
const file = process.argv[2] || 'shell.html'; const src = fs.readFileSync(file, 'utf8');
const masked = src.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '));   // 줄 번호는 그대로 두고 주석만 지운다
const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi; const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chk-')); let m, n = 0; const bad = [];
while ((m = re.exec(masked))) {
  const attrs = m[1]; if (/\bsrc\s*=/.test(attrs)) continue;
  const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1]; if (type && !/^(text\/javascript|module|application\/javascript)$/i.test(type)) continue;
  n++; const startLine = src.slice(0, m.index).split('\n').length; const f = path.join(tmp, 'b' + n + (type === 'module' ? '.mjs' : '.js'));
  fs.writeFileSync(f, src.substr(m.index + m[0].indexOf('>') + 1, m[2].length));
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) { const err = String(e.stderr); const ln = +((err.match(/:(\d+)\n/) || [])[1] || 1); bad.push(`블록 ${n} (${startLine}줄에서 시작, 파일 ${startLine + ln - 1}줄 부근): ` + (err.split('\n').find(l => /Error/.test(l)) || err.slice(0, 120))); }
}
fs.rmSync(tmp, { recursive: true, force: true });
bad.forEach(b => console.log('  ✗ ' + b)); console.log(`${path.basename(file)} 인라인 스크립트 ${n}개, 오류 ${bad.length}`); process.exit(bad.length ? 1 : 0);
