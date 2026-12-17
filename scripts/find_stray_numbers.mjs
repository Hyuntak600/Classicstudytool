import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRoot = path.join(root, 'data');
const reportPath = path.join(root, 'docs', 'stray-numbers.md');
const excludedPaths = new Set();

for (let index = 2; index < process.argv.length; index += 1) {
  if (process.argv[index] !== '--exclude' || !process.argv[index + 1]) {
    throw new Error('사용법: node scripts/find_stray_numbers.mjs [--exclude data/언어/작품/파일.js]');
  }
  excludedPaths.add(process.argv[index + 1].replace(/\\/gu, '/'));
  index += 1;
}

function posix(value) {
  return value.split(path.sep).join('/');
}

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== 'trans') files.push(...walk(fullPath));
    else if (entry.isFile() && /^data-lines.*\.js$/iu.test(entry.name)) files.push(fullPath);
  }
  return files;
}

function findArray(source) {
  const match = /window\.__RAW_CHAPTER_DATA\s*(?:\[\s*(['"])[^'"]+\1\s*\])?\s*=\s*\[/u.exec(source);
  if (!match) throw new Error('데이터 배열 할당을 찾지 못함');
  const start = match.index + match[0].lastIndexOf('[');
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '[') depth += 1;
    else if (char === ']') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error('데이터 배열이 닫히지 않음');
}

function splitArrayItems(arraySource) {
  const start = arraySource.indexOf('[');
  const end = arraySource.lastIndexOf(']');
  if (start < 0 || end <= start) throw new Error('데이터 배열 범위를 찾지 못함');

  const items = [];
  let itemStart = start + 1;
  let objectDepth = 0;
  let arrayDepth = 0;
  let inString = false;
  let escaped = false;
  for (let index = itemStart; index < end; index += 1) {
    const char = arraySource[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') objectDepth += 1;
    else if (char === '}') objectDepth -= 1;
    else if (char === '[') arrayDepth += 1;
    else if (char === ']') arrayDepth -= 1;
    else if (char === ',' && objectDepth === 0 && arrayDepth === 0) {
      const item = arraySource.slice(itemStart, index).trim();
      if (item) items.push(item);
      itemStart = index + 1;
    }
  }
  const lastItem = arraySource.slice(itemStart, end).trim();
  if (lastItem) items.push(lastItem);
  return items;
}

function stripTrailingCommas(value) {
  let output = '';
  let inString = false;
  let escaped = false;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (inString) {
      output += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      output += char;
    } else if (char === ',') {
      let next = index + 1;
      while (/\s/u.test(value[next] || '')) next += 1;
      if (value[next] !== '}' && value[next] !== ']') output += char;
    } else {
      output += char;
    }
  }
  return output;
}

function escapeCell(value) {
  return String(value ?? '').replace(/\|/gu, '\\|').replace(/\r?\n/gu, ' ');
}

function candidateFromMalformedRow(source, file, rowNumber) {
  if (/"plain"\s*:\s*true/u.test(source)) return null;
  const wordMatch = /"words"\s*:\s*\[\s*\{\s*"g"\s*:\s*"(\d+)"/u.exec(source);
  if (!wordMatch) return null;
  const refMatch = /"ref"\s*:\s*("(?:\\.|[^"\\])*")/u.exec(source);
  let ref = '(ref 없음)';
  if (refMatch) {
    try {
      ref = JSON.parse(refMatch[1]);
    } catch {
      ref = refMatch[1].slice(1, -1);
    }
  }
  return { file, rowNumber, ref, token: wordMatch[1] };
}

const findings = [];
const parseFailures = [];
const files = walk(dataRoot).sort();
let scannedFileCount = 0;
for (const file of files) {
  const relative = posix(path.relative(root, file));
  if (excludedPaths.has(relative)) continue;

  const source = readFileSync(file, 'utf8');
  let rowSources;
  try {
    rowSources = splitArrayItems(findArray(source));
  } catch (error) {
    parseFailures.push({ file: relative, rowNumber: '—', reason: error.message });
    continue;
  }
  scannedFileCount += 1;

  rowSources.forEach((rowSource, index) => {
    const rowNumber = index + 1;
    let row;
    try {
      row = JSON.parse(stripTrailingCommas(rowSource));
    } catch (error) {
      parseFailures.push({ file: relative, rowNumber, reason: error.message });
      const candidate = candidateFromMalformedRow(rowSource, relative, rowNumber);
      if (candidate) findings.push(candidate);
      return;
    }
    if (!row || row.plain === true || !Array.isArray(row.words)) return;
    const firstWord = row.words[0];
    if (!firstWord || typeof firstWord.g !== 'string' || !/^\d+$/u.test(firstWord.g.trim())) return;
    findings.push({ file: relative, rowNumber, ref: row.ref || '(ref 없음)', token: firstWord.g.trim() });
  });
}

const lines = [
  '# 행 첫 단어의 숫자 검사',
  '',
  '> `data-lines*.js` 원문 분석 파일에서 `plain: true`가 아닌 행의 첫 단어가 숫자만으로 된 경우를 찾았습니다. `data/trans` 번역 파일은 구조가 달라 제외했습니다.',
  '> 자동 수정하지 않았으며, 숫자 표기가 실제 원문인지 행 번호가 잘못 들어간 것인지는 확인이 필요합니다.',
  `> 검사 파일: ${scannedFileCount}개${excludedPaths.size ? ` (제외: ${[...excludedPaths].join(', ')})` : ''}`,
  `> 후보: ${findings.length}행`,
  `> 데이터 구조를 읽지 못한 행/파일: ${parseFailures.length}개`,
  '',
  '| 데이터 파일 | 배열 행 | ref (작품·권·행) | 첫 단어 |',
  '|---|---:|---|---:|',
];

if (findings.length) {
  for (const finding of findings) {
    lines.push(`| \`${finding.file}\` | ${finding.rowNumber} | ${escapeCell(finding.ref)} | ${finding.token} |`);
  }
} else {
  lines.push('| — | — | 후보 없음 | — |');
}

if (parseFailures.length) {
  lines.push('', '## 구조가 잘못되어 JSON 판독이 불가능한 행', '', '| 파일 | 배열 행 | 사유 |', '|---|---:|---|');
  for (const failure of parseFailures) {
    lines.push(`| \`${failure.file}\` | ${failure.rowNumber} | ${escapeCell(failure.reason)} |`);
  }
}

mkdirSync(path.dirname(reportPath), { recursive: true });
writeFileSync(reportPath, `${lines.join('\n')}\n`, 'utf8');
console.log(`검사 완료: ${scannedFileCount}개 파일, ${findings.length}개 후보, ${parseFailures.length}개 판독 건너뜀`);
console.log(`보고서: ${posix(path.relative(root, reportPath))}`);
