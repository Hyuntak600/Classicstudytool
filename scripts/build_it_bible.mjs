// 성경 번역(eBible.org USFM, 퍼블릭 도메인 판) → data/trans/<언어>/data-book<책>.js (기본은 이탈리아어 Riveduta 1927)
// 사용: node scripts/build_it_bible.mjs <usfm 폴더> [--write]   (--write 가 없으면 보고만 한다)
// USFM 은 https://ebible.org/Scriptures/ita1927_usfm.zip 을 새 빈 폴더에 풀어 둔 것.
// 앱의 번역 칸 구조(shell.html SJ_attachLineTrans): window.__SJ_TR['it:data-lines<책><장>'] = { 절: 번역 }.
// 원칙(정확성이 신뢰의 핵심): 앱 데이터의 절 번호와 Riveduta 의 절 번호가 어긋나는 장에는 붙이지 않는다.
//  - 구약(히브리어 번호): 두 쪽의 절 번호 집합이 같을 때만. 시편만 제목 줄(히브리어는 제목을 1~2절로 센다)을 따로 처리
//  - 신약(SBLGNT): 앱 절 ⊂ 이탈리아어 절이고, 이탈리아어에만 있는 절이 비평본에 없는 것으로 알려진 절(아래 TR_ONLY)일 때만
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2], WRITE = process.argv.includes('--write');
const ARG = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').slice(n.length + 3);
const LANG = ARG('lang') || 'it', TAG = ARG('tag') || 'ita1927', NAME = ARG('name') || 'Riveduta 1927 (Giovanni Luzzi)';   // 예: --lang=en --tag=engbsb --name="Berean Standard Bible"
if (!SRC) { console.error('사용: node scripts/build_it_bible.mjs <usfm 폴더> [--write]'); process.exit(1); }

// [앱 폴더, 앱 책 이름(파일 이름에 쓰는 것), USFM 코드, 원문 언어 폴더]
const BOOKS = [
  ['genesis', 'Genesis', 'GEN', 'hebrew'], ['exodus', 'Exodus', 'EXO', 'hebrew'], ['leviticus', 'Leviticus', 'LEV', 'hebrew'], ['numbers', 'Numbers', 'NUM', 'hebrew'],
  ['deuteronomy', 'Deuteronomy', 'DEU', 'hebrew'], ['joshua', 'Joshua', 'JOS', 'hebrew'], ['judges', 'Judges', 'JDG', 'hebrew'], ['ruth', 'Ruth', 'RUT', 'hebrew'],
  ['samuela', 'SamuelA', '1SA', 'hebrew'], ['samuelb', 'SamuelB', '2SA', 'hebrew'], ['kingsa', 'KingsA', '1KI', 'hebrew'], ['kingsb', 'KingsB', '2KI', 'hebrew'],
  ['chroniclesa', 'ChroniclesA', '1CH', 'hebrew'], ['chroniclesb', 'ChroniclesB', '2CH', 'hebrew'], ['ezra', 'Ezra', 'EZR', 'hebrew'], ['nehemiah', 'Nehemiah', 'NEH', 'hebrew'],
  ['esther', 'Esther', 'EST', 'hebrew'], ['job', 'Job', 'JOB', 'hebrew'], ['psalms', 'Psalms', 'PSA', 'hebrew'], ['proverbs', 'Proverbs', 'PRO', 'hebrew'],
  ['ecclesiastes', 'Ecclesiastes', 'ECC', 'hebrew'], ['song', 'Song', 'SNG', 'hebrew'], ['isaiah', 'Isaiah', 'ISA', 'hebrew'], ['jeremiah', 'Jeremiah', 'JER', 'hebrew'],
  ['lamentations', 'Lamentations', 'LAM', 'hebrew'], ['ezekiel', 'Ezekiel', 'EZK', 'hebrew'], ['daniel', 'Daniel', 'DAN', 'hebrew'], ['hosea', 'Hosea', 'HOS', 'hebrew'],
  ['joel', 'Joel', 'JOL', 'hebrew'], ['amos', 'Amos', 'AMO', 'hebrew'], ['obadiah', 'Obadiah', 'OBA', 'hebrew'], ['jonah', 'Jonah', 'JON', 'hebrew'], ['micah', 'Micah', 'MIC', 'hebrew'],
  ['nahum', 'Nahum', 'NAM', 'hebrew'], ['habakkuk', 'Habakkuk', 'HAB', 'hebrew'], ['zephaniah', 'Zephaniah', 'ZEP', 'hebrew'], ['haggai', 'Haggai', 'HAG', 'hebrew'],
  ['zechariah', 'Zechariah', 'ZEC', 'hebrew'], ['malachi', 'Malachi', 'MAL', 'hebrew'],
  ['matthew', 'Matthew', 'MAT', 'greek'], ['mark', 'Mark', 'MRK', 'greek'], ['luke', 'Luke', 'LUK', 'greek'], ['john', 'John', 'JHN', 'greek'], ['acts', 'Acts', 'ACT', 'greek'],
  ['romans', 'Romans', 'ROM', 'greek'], ['corinthiansa', 'CorinthiansA', '1CO', 'greek'], ['corinthiansb', 'CorinthiansB', '2CO', 'greek'], ['galatians', 'Galatians', 'GAL', 'greek'],
  ['ephesians', 'Ephesians', 'EPH', 'greek'], ['philippians', 'Philippians', 'PHP', 'greek'], ['colossians', 'Colossians', 'COL', 'greek'],
  ['thessaloniansa', 'ThessaloniansA', '1TH', 'greek'], ['thessaloniansb', 'ThessaloniansB', '2TH', 'greek'], ['timothya', 'TimothyA', '1TI', 'greek'], ['timothyb', 'TimothyB', '2TI', 'greek'],
  ['titus', 'Titus', 'TIT', 'greek'], ['philemon', 'Philemon', 'PHM', 'greek'], ['hebrews', 'Hebrews', 'HEB', 'greek'], ['james', 'James', 'JAS', 'greek'],
  ['petera', 'PeterA', '1PE', 'greek'], ['peterb', 'PeterB', '2PE', 'greek'], ['johna', 'JohnA', '1JN', 'greek'], ['johnb', 'JohnB', '2JN', 'greek'], ['johnc', 'JohnC', '3JN', 'greek'],
  ['jude', 'Jude', 'JUD', 'greek'], ['revelation', 'Revelation', 'REV', 'greek'],
];
// 비평본(SBLGNT)에 없지만 전통 본문(Riveduta)에는 있는 절 — 이 절들만 이탈리아어 쪽에 더 있어도 번호가 어긋나지 않는다
const TR_ONLY = { MAT: { 12: [47], 17: [21], 18: [11], 21: [44], 23: [14] }, MRK: { 7: [16], 9: [44, 46], 11: [26], 15: [28] }, LUK: { 17: [36], 23: [17] }, JHN: { 5: [4] }, ACT: { 8: [37], 15: [34], 24: [7], 28: [29] }, ROM: { 16: [24] } };

// ---- USFM 읽기 ----
function clean(s) {
  return s
    .replace(/\\f\s[\s\S]*?\\f\*/g, '').replace(/\\x\s[\s\S]*?\\x\*/g, '').replace(/\\fe\s[\s\S]*?\\fe\*/g, '')
    .replace(/\\w\s([^|\\]*)(?:\|[^\\]*)?\\w\*/g, '$1')
    .replace(/\\\+?\w+\*/g, '').replace(/\\\+?(?:nd|add|qs|wj|tl|sc|bk|k|pn|dc|ord|em|bd|it|sup)\s/g, '')
    .replace(/\s+/g, ' ').trim();
}
function readBook(code) {
  const f = fs.readdirSync(SRC).find(x => x.includes(code + TAG) && x.endsWith('.usfm'));
  if (!f) return null;
  const chapters = {}, titles = {}, ranged = new Set();
  let ch = 0, v = null;
  for (const raw of fs.readFileSync(path.join(SRC, f), 'utf8').split(/\r?\n/)) {
    let m;
    if ((m = raw.match(/^\\c\s+(\d+)/))) { ch = +m[1]; chapters[ch] = chapters[ch] || {}; v = null; continue; }
    if (!ch) continue;
    if ((m = raw.match(/^\\d\s*(.*)$/))) { titles[ch] = ((titles[ch] || '') + ' ' + clean(m[1])).trim(); v = null; continue; }
    if (/^\\(?:s\d?|r|mr|ms\d?|sr|sp)\b/.test(raw)) { v = null; continue; }
    if (/^\\(?:rem|h|toc\d|mt\d?|id|ide|cl|cp|b|mi|nb)\b/.test(raw)) continue;
    if ((m = raw.match(/^\\v\s+(\d+)(?:[-–](\d+))?\s*(.*)$/))) {
      const a = +m[1], b = m[2] ? +m[2] : a;
      if (b !== a) for (let i = a; i <= b; i++) ranged.add(ch + ':' + i);
      chapters[ch][a] = clean(m[3]); v = a; continue;
    }
    if (v != null) {   // 시 구조 줄(\q1 …)·이어지는 줄: 앞 절에 붙인다
      const t = clean(raw.replace(/^\\(?:q\d?|p|m|pi\d?|li\d?|qr|qc|qm\d?|pm)\s*/, ''));
      if (t) chapters[ch][v] = (chapters[ch][v] + ' ' + t).trim();
    }
  }
  return { chapters, titles, ranged };
}

// ---- 앱 쪽 절 번호 읽기: data-lines<책><장>.js 의 ref 끝 번호 ----
function appChapterKeys(lang, folder, bookName, ch) {
  const f = path.join(ROOT, 'data', lang, folder, `data-lines${bookName}${ch}.js`);
  if (!fs.existsSync(f)) return null;
  const keys = [], lens = {};
  const parts = fs.readFileSync(f, 'utf8').split('"ref"');
  for (const seg of parts.slice(1)) {
    const m = seg.match(/^\s*:\s*"[^"]*?(\d+(?:[-–]\d+)?)"/); if (!m) continue;
    keys.push(m[1]); lens[m[1]] = (seg.match(/"g"\s*:\s*"/g) || []).length;
  }
  if (!keys.length) return null;
  keys.lens = lens; return keys;
}
// 절별 길이(원문 단어 수 ↔ 이탈리아어 단어 수)의 상관: 한 절씩 밀려 붙으면 크게 떨어진다. 6절 미만은 판단하지 않는다(null)
function lenCorr(keys, map) {
  const xs = [], ys = [];
  for (const k of keys) if (map[k] != null) { xs.push(keys.lens[k] || 0); ys.push(map[k].split(/\s+/).length); }
  if (xs.length < 6) return null;
  const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
  let sxy = 0, sxx = 0, syy = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; syy += (ys[i] - my) ** 2; });
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
const TITLE_RE = /^(Per il Capo|Al maestro|Salmo|Cantico|Maschil|Mictam|Preghiera|Lode|Canto|Inno|Sigaion|Di |Un salmo|Salmo|Alleluia)/i;
const range = k => { const m = String(k).match(/^(\d+)(?:[-–](\d+))?$/); const a = +m[1], b = m[2] ? +m[2] : a; return Array.from({ length: b - a + 1 }, (_, i) => a + i); };

const report = { books: 0, chapters: 0, mapped: 0, skipped: [], psalmOffset: 0 };
const outBooks = {};
for (const [folder, name, code, lang] of BOOKS) {
  const bk = readBook(code); if (!bk) { console.warn('USFM 없음', code); continue; }
  report.books++;
  const files = fs.readdirSync(path.join(ROOT, 'data', lang, folder)).filter(f => new RegExp('^data-lines' + name + '\\d+\\.js$').test(f));
  const chs = files.map(f => +f.match(/(\d+)\.js$/)[1]).sort((a, b) => a - b);
  for (const ch of chs) {
    report.chapters++;
    const keys = appChapterKeys(lang, folder, name, ch), it = bk.chapters[ch];
    if (!keys || !it) { report.skipped.push(`${name} ${ch}: ${!keys ? '앱 데이터 없음' : '이탈리아어 장 없음'}`); continue; }
    const appNums = new Set(keys.flatMap(range)), itNums = Object.keys(it).map(Number).sort((a, b) => a - b), itSet = new Set(itNums);
    if (itNums.some(n => bk.ranged.has(ch + ':' + n))) { report.skipped.push(`${name} ${ch}: 이탈리아어 절 묶음으로 붙이지 않음`); continue; }
    let map = null, shifted = false;   // 앱 절 번호(문자열) → 번역. shifted = 절 번호를 옮겨 붙인 경우(시편 제목, 신약 전통 본문 절)
    const direct = () => { const o = {}; for (const k of keys) { const parts = range(k).map(n => it[n]); if (parts.some(x => x == null)) return null; o[k] = parts.join(' '); } return o; };
    if (lang === 'greek') {
      const extra = itNums.filter(n => !appNums.has(n)), allowed = (TR_ONLY[code] || {})[ch] || [];
      if ([...appNums].every(n => itSet.has(n)) && extra.every(n => allowed.includes(n))) { map = direct(); shifted = extra.length > 0; }
    } else if (folder === 'psalms') {
      // Riveduta 는 시편 제목을 1절 본문에 합쳐 둔다. 히브리어는 제목을 따로 1~2절로 세는 시편이 많다(d = 제목 절 수).
      // 제목 절 수 d>0 이면 히브리어 v(d+1) ← 이탈리아어 v1(제목 포함 전체), 이후 v(i+d) ← v i. 제목만 있는 히브리어 1..d 절은 비워 둔다.
      // d=0 이면 번호가 같고 제목이 1절에 들어 있는 것도 같으므로 그대로 붙인다(아래 길이 상관 검사가 한 번 더 거른다).
      const d = appNums.size - itNums.length, titled = TITLE_RE.test(it[1] || '');
      if (d === 0 && [...appNums].every(n => itSet.has(n))) map = direct();
      else if (bk.titles[ch] && (d === 1 || d === 2) && Math.max(...appNums) === itNums.length + d && appNums.size === Math.max(...appNums)) {
        // 제목이 따로 있는 판(\\d 줄, 예: 영어): 히브리어 1절(제목)에 제목을, 나머지는 한 줄씩 밀어 붙인다
        const o = {}; let ok = true;
        for (const k of keys) { const parts = range(k).map(n => n <= d ? (n === 1 ? bk.titles[ch] : '') : it[n - d]); if (parts.some(x => x == null)) { ok = false; break; } const s2 = parts.filter(Boolean).join(' '); if (s2) o[k] = s2; }
        if (ok) { map = o; shifted = true; report.psalmOffset++; }
      }
      else if (titled && (d === 1 || d === 2) && Math.max(...appNums) === itNums.length + d && appNums.size === Math.max(...appNums)) {
        const o = {}; let ok = true;
        for (const k of keys) { const parts = range(k).map(n => n <= d ? '' : (n === d + 1 ? it[1] : it[n - d])); if (parts.some(x => x == null)) { ok = false; break; } const s = parts.filter(Boolean).join(' '); if (s) o[k] = s; }
        if (ok) { map = o; shifted = true; report.psalmOffset++; }
      }
    } else if (appNums.size === itSet.size && [...appNums].every(n => itSet.has(n))) map = direct();
    if (!map || !Object.keys(map).length) { report.skipped.push(`${name} ${ch}: 절 번호가 달라 붙이지 않음`); continue; }
    const cr = lenCorr(keys, map);
    if (cr != null && cr < (shifted ? 0.3 : -0.3)) { report.skipped.push(`${name} ${ch}: 길이 상관 낮음(${cr.toFixed(2)})으로 붙이지 않음`); continue; }
    (report.corrs = report.corrs || []).push(cr);
    (outBooks[name] = outBooks[name] || {})[ch] = map; report.mapped++;
  }
}
console.log(`책 ${report.books} · 앱 장 ${report.chapters} · 붙인 장 ${report.mapped} (시편 제목 오프셋 ${report.psalmOffset}) · 건너뜀 ${report.skipped.length}`);
const byBook = {}; report.skipped.forEach(s => { const [b, c] = s.split(' '); (byBook[b] = byBook[b] || []).push(c.replace(':', '')); });
console.log('건너뛴 장:', Object.entries(byBook).map(([b, c]) => `${b}[${c.join(',')}]`).join(' ').slice(0, 2400));

if (WRITE) {
  const dir = path.join(ROOT, 'data', 'trans', LANG); fs.mkdirSync(dir, { recursive: true });
  for (const [name, chs] of Object.entries(outBooks)) {
    let s = `// ${name} (${LANG}): ${NAME}, 퍼블릭 도메인 — eBible.org ${TAG}. scripts/build_it_bible.mjs 로 만든다(앱 절 번호와 맞는 장만).\nwindow.__SJ_TR = window.__SJ_TR || {};\n`;
    for (const ch of Object.keys(chs).map(Number).sort((a, b) => a - b)) s += `window.__SJ_TR["${LANG}:data-lines${name}${ch}"] = ${JSON.stringify(chs[ch])};\n`;
    fs.writeFileSync(path.join(dir, `data-book${name}.js`), s);
  }
  fs.writeFileSync(path.join(dir, '_bible-books.json'), JSON.stringify(Object.keys(outBooks)) + '\n');
  console.log(`쓴 책 파일 ${Object.keys(outBooks).length}개 → data/trans/${LANG}/`);
}
