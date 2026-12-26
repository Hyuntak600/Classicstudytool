#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const OUTPUT = path.join(ROOT, 'docs', 'translation-coverage.md');
const LANGUAGES = ['ko', 'en', 'zh-Hans', 'zh-Hant', 'es', 'pt', 'ru', 'de', 'fr', 'it'];
const cache = new Map();
const catalog = JSON.parse(fs.readFileSync(path.join(DATA, 'catalog.json'), 'utf8'));

function loadFile(file, globalName) {
  if (cache.has(file)) return cache.get(file);
  const win = { [globalName]: {} };
  new Function('window', fs.readFileSync(file, 'utf8'))(win);
  cache.set(file, win[globalName]);
  return win[globalName];
}

function lineNumber(ref) {
  const match = /(\d+)\s*$/.exec(ref || '');
  return match ? Number(match[1]) : null;
}

function chapterRows(chapter) {
  const file = chapter.file ? path.join(ROOT, chapter.file) : null;
  let fileData = file && fs.existsSync(file) ? loadFile(file, '__RAW_CHAPTER_DATA') : null;
  const delta = !!(fileData && fileData['delta:' + chapter.id]);
  let rows = fileData && fileData[chapter.id];

  if ((!Array.isArray(rows) || delta) && chapter.bundle) {
    const bundle = path.join(ROOT, chapter.bundle);
    if (fs.existsSync(bundle)) {
      const base = loadFile(bundle, '__RAW_CHAPTER_DATA')[chapter.id];
      if (Array.isArray(base) && delta && Array.isArray(rows)) {
        const merged = new Map(base.map(row => [row.ref, row]));
        rows.forEach(row => merged.set(row.ref, row));
        rows = [...merged.values()].sort((a, b) => (lineNumber(a.ref) || 0) - (lineNumber(b.ref) || 0));
      } else if (!Array.isArray(rows)) {
        rows = base;
      }
    }
  }
  return Array.isArray(rows) ? rows.filter(row => row && typeof row.ref === 'string') : [];
}

const transIndex = new Map();
function ensureTransIndex(language) {
  if (transIndex.has(language)) return transIndex.get(language);
  const byChapter = new Map();
  const dir = path.join(DATA, 'trans', language);
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()) {
      const obj = loadFile(path.join(dir, name), '__SJ_TR');
      for (const [k, v] of Object.entries(obj)) {
        if (k.startsWith(language + ':') && v && typeof v === 'object') {
          byChapter.set(k.slice(language.length + 1), v);
        }
      }
    }
  }
  transIndex.set(language, byChapter);
  return byChapter;
}

function translationMap(language, chapter) {
  if (language === 'ko') return null;
  const byChapter = ensureTransIndex(language);
  const exact = byChapter.get(chapter.id);
  if (exact) return exact;
  const base = path.basename(chapter.file || '', '.js');
  return byChapter.get(base) || {};
}

function missingRanges(numbers) {
  const sorted = [...new Set(numbers)].filter(Number.isFinite).sort((a, b) => a - b);
  const ranges = [];
  for (const number of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && number === last[1] + 1) last[1] = number;
    else ranges.push([number, number]);
  }
  return ranges.map(([start, end]) => start === end ? String(start) : start + '–' + end).join(', ');
}

function renderCell(stats, sourceCount) {
  const details = [];
  if (stats.missingNumbers.length) details.push(missingRanges(stats.missingNumbers));
  if (stats.unmappedMissing) details.push('행 번호 없음 ' + stats.unmappedMissing + '개');
  const detail = details.length ? details.join(', ') : '—';
  return stats.translated + ' / ' + sourceCount + ' (' + detail + ')';
}

const languages = Object.fromEntries(LANGUAGES.map(language => [language, {
  source: 0,
  translated: 0,
  chapters: 0
}]));
const chaptersWithRows = [];
const chaptersWithoutRows = [];

for (const chapter of catalog.chapters) {
  const rows = chapterRows(chapter);
  if (!rows.length) {
    chaptersWithoutRows.push(chapter);
    continue;
  }

  const result = { chapter, rows, stats: {} };
  for (const language of LANGUAGES) {
    const map = translationMap(language, chapter);
    const missingNumbers = [];
    let translated = 0;
    let unmappedMissing = 0;
    for (const row of rows) {
      const number = lineNumber(row.ref);
      const value = language === 'ko' ? row.trans : map[String(number)];
      if (typeof value === 'string' && value.trim()) {
        translated++;
      } else if (number === null) {
        unmappedMissing++;
      } else {
        missingNumbers.push(number);
      }
    }
    result.stats[language] = { translated, missingNumbers, unmappedMissing };
    languages[language].source += rows.length;
    languages[language].translated += translated;
    if (translated) languages[language].chapters++;
  }
  chaptersWithRows.push(result);
}

const percent = (translated, source) => source ? (translated * 100 / source).toFixed(2) + '%' : '0.00%';
const lines = [
  '# 번역 커버리지',
  '',
  '`node scripts/translation_coverage.mjs`로 `data/catalog.json`, 권·장 데이터, `data/trans/`를 읽어 생성했습니다.',
  '',
  '- 카탈로그: 작품 ' + Object.keys(catalog.works).length.toLocaleString('ko') + '개, 권·장 ' + catalog.chapters.length.toLocaleString('ko') + '개.',
  '- 원문 행이 있는 장: ' + chaptersWithRows.length.toLocaleString('ko') + '개. 장 파일과 묶음 파일 모두에서 원문 행을 찾지 못한 장: ' + chaptersWithoutRows.length.toLocaleString('ko') + '개.',
  '- `ref`가 있는 행을 원문 행으로 셌으며, 미분석(plain) 행도 포함합니다. 비어 있지 않은 번역만 해당 원문 행과 연결해 셉니다. 번역이 없는 행 번호는 연속 범위로 묶었습니다.',
  '- 한눈에 보는 요약 문서는 `docs/translation-status.md`를 참고하세요.',
  '- 한국어는 각 행의 `trans` 필드, 그 외 언어는 앱과 같이 `data/trans/<언어>/data-lines*.js` 및 성경 책 묶음 `data/trans/<언어>/data-book*.js`의 장별 행 번호 사전으로 셌습니다.',
  '',
  '## 전체 합계',
  '',
  '| 언어 | 원문 행 | 번역 행 | 비율 | 번역이 있는 장 |',
  '|---|---:|---:|---:|---:|'
];

for (const language of LANGUAGES) {
  const totals = languages[language];
  lines.push('| ' + language + ' | ' + totals.source.toLocaleString('ko') + ' | ' + totals.translated.toLocaleString('ko') + ' | ' + percent(totals.translated, totals.source) + ' | ' + totals.chapters.toLocaleString('ko') + ' |');
}

lines.push('', '## 장별 상세', '', '각 언어 칸은 `번역 행 / 원문 행 (누락 행 번호)`입니다. `—`는 누락된 행이 없다는 뜻입니다.');

const grouped = new Map();
for (const item of chaptersWithRows) {
  const key = item.chapter.key;
  if (!grouped.has(key)) grouped.set(key, []);
  grouped.get(key).push(item);
}

for (const [key, items] of grouped) {
  const work = catalog.works[key] || { title: key, unit: 'unit' };
  lines.push(
    '',
    '### ' + work.title + ' (`' + key + '`)',
    '',
    '| ' + work.unit + ' | 원문 행 | ' + LANGUAGES.join(' | ') + ' |',
    '|---:|---:|' + LANGUAGES.map(() => '---:').join('|') + '|'
  );
  for (const { chapter, rows, stats } of items) {
    lines.push('| ' + chapter.book + ' | ' + rows.length + ' | ' + LANGUAGES.map(language => renderCell(stats[language], rows.length)).join(' | ') + ' |');
  }
}

if (chaptersWithoutRows.length) {
  const emptyByWork = new Map();
  for (const chapter of chaptersWithoutRows) {
    if (!emptyByWork.has(chapter.key)) emptyByWork.set(chapter.key, []);
    emptyByWork.get(chapter.key).push(chapter.book);
  }
  lines.push('', '## 원문 행이 없는 카탈로그 항목', '', '장 파일과 묶음 파일 모두에서 `ref` 행을 찾지 못한 장입니다. 원문 데이터가 추가되기 전까지 번역 커버리지는 계산할 수 없습니다.', '');
  for (const [key, books] of emptyByWork) {
    const work = catalog.works[key] || { title: key };
    lines.push('- **' + work.title + ' (`' + key + '`)**: ' + [...new Set(books)].sort((a, b) => a - b).join(', '));
  }
}

fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
fs.writeFileSync(OUTPUT, lines.join('\n') + '\n', 'utf8');
console.log('Wrote ' + path.relative(ROOT, OUTPUT) + ': ' + chaptersWithRows.length + ' chapters with rows, ' + chaptersWithoutRows.length + ' without rows.');
