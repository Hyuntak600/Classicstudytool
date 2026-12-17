import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRoot = path.join(root, 'data');
const reportPath = path.join(root, 'docs', 'data-check.md');
const decoder = new TextDecoder('utf-8', { fatal: true });
const workResults = new Map();
// 원문이 아닌 줄: 위키문헌 저작권 틀, 현대 교감기, 전자책 정오표·편집 표시. 저작권 문제가 생길 수 있어 오류로 본다.
const NOT_ORIGINAL = [
  [/作品在全世界都屬於公有領域|^(?:Publicdomain|false)+$|^本作品原文沒有句讀|^今人為方便閱讀而添加標點/u, '위키문헌 저작권 안내 틀'],
  [/^[〇一二三四五六七八九]+頁[〇一二三四五六七八九]+行/u, '현대 판본 교감기(쪽·행 표시)'],
  [/Template:|\{\{|\}\}|\*[(\[]|[)\]]\*/u, '위키 틀·편집 표시 찌꺼기'],
  [/Project ?Gutenberg|^Lista de erros corrigidos$|^Produced by /u, '전자책 제작 안내'],
];
const knownMojibake = /(?:\uFFFD|\u00C3[\u0080-\u00BF]|\u00C2[\u0080-\u00BF]|â(?:€|„|…|†|‡|ˆ|‰|‹|‘|’|“|”|•|–|—|˜|™|›)|ï»¿|ðŸ)/u;

function posix(value) {
  return value.split(path.sep).join('/');
}

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(fullPath));
    else if (entry.isFile() && /^data-lines.*\.js$/i.test(entry.name)) files.push(fullPath);
  }
  return files;
}

function getWork(relativePath) {
  const parts = relativePath.split(path.sep);
  if (parts.length !== 4 || parts[0] !== 'data' || parts[1] === 'trans') return null;
  return `${parts[1]}/${parts[2]}`;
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

function stable(value, omitRowIds = false) {
  if (Array.isArray(value)) return `[${value.map(item => stable(item)).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).filter(key => !(omitRowIds && (key === 'ref' || key === 'id'))).sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function parseRef(ref) {
  const match = /(\d+)(?:\s*[-–—]\s*(\d+))?\s*$/u.exec(ref);
  if (!match) return null;
  const prefix = ref.slice(0, match.index).replace(/[\s.:：回章節절장]+$/u, '');
  return {
    prefix,
    start: Number(match[1]),
    end: Number(match[2] || match[1]),
  };
}

function newWorkResult() {
  return {
    files: 0,
    rows: 0,
    sourceOnlyFiles: [],
    sourceOnlyRows: 0,
    issues: [],
    refs: new Map(),
    ids: new Map(),
    contents: new Map(),
  };
}

function addIssue(result, severity, type, file, detail, rowNumber = null) {
  result.issues.push({ severity, type, file, detail, rowNumber });
}

function checkBlankStrings(value, result, file, ref, rowNumber, location = '') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => checkBlankStrings(item, result, file, ref, rowNumber, `${location}[${index}]`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (!location && key === 'trans') continue;
    const field = location ? `${location}.${key}` : key;
    if (typeof child === 'string' && child.trim() === '') {
      addIssue(result, '확인 필요', '빈 문자열', file, `행 ${rowNumber}${ref ? ` (${ref})` : ''}: ${field}`, rowNumber);
    } else {
      checkBlankStrings(child, result, file, ref, rowNumber, field);
    }
  }
}

function checkSequence(rows, result, file) {
  let previous = null;
  rows.forEach((row, index) => {
    if (!row || typeof row.ref !== 'string' || !row.ref.trim()) return;
    const current = parseRef(row.ref);
    if (!current) {
      addIssue(result, '확인 필요', '행 번호 판독 불가', file, `행 ${index + 1}: ${row.ref}`, index + 1);
      previous = null;
      return;
    }
    if (previous && current.prefix !== previous.value.prefix) {
      addIssue(result, '확인 필요', '참조 범위 변경', file,
        `행 ${previous.row}: ${previous.value.prefix} → 행 ${index + 1}: ${current.prefix}`, index + 1);
    } else if (previous) {
      const expected = previous.value.end + 1;
      if (current.start > expected) {
        addIssue(result, '확인 필요', '행 번호 건너뜀', file,
          `${previous.value.end} 다음 ${current.start} (행 ${index + 1}, ${row.ref})`, index + 1);
      } else if (current.start < expected) {
        addIssue(result, '오류', '행 번호 역행 또는 겹침', file,
          `이전 ${previous.value.end} 다음 ${current.start} (행 ${index + 1}, ${row.ref})`, index + 1);
      }
    }
    previous = { value: current, row: index + 1 };
  });
}

function inspectFile(file) {
  const relativePath = path.relative(root, file);
  const relative = posix(relativePath);
  const work = getWork(relativePath);
  if (!work) return;
  let result = workResults.get(work);
  if (!result) {
    result = newWorkResult();
    workResults.set(work, result);
  }
  result.files += 1;
  const buffer = readFileSync(file);
  let source;
  try {
    source = decoder.decode(buffer);
  } catch {
    addIssue(result, '오류', '인코딩 오류', relative, '파일이 올바른 UTF-8이 아님');
    return;
  }
  const mojibakeMatch = knownMojibake.exec(source);
  if (mojibakeMatch) {
    const lineNumber = source.slice(0, mojibakeMatch.index).split('\n').length;
    const snippet = source.slice(Math.max(0, mojibakeMatch.index - 24), mojibakeMatch.index + 36).replace(/\s+/gu, ' ').trim();
    addIssue(result, '오류', '깨진 문자 후보', relative, `${lineNumber}행 부근: ${snippet}`);
  }

  let rows;
  try {
    rows = JSON.parse(stripTrailingCommas(findArray(source)));
  } catch (error) {
    addIssue(result, '오류', '파일 구조 오류', relative, error.message);
    return;
  }
  if (!Array.isArray(rows)) {
    addIssue(result, '오류', '파일 구조 오류', relative, '최상위 데이터가 배열이 아님');
    return;
  }
  result.rows += rows.length;
  const emptyTranslations = rows.filter(row => row && typeof row.trans === 'string' && !row.trans.trim());
  if (rows.length && emptyTranslations.length === rows.length) {
    result.sourceOnlyFiles.push({ file: relative, rows: rows.length });
    result.sourceOnlyRows += rows.length;
  } else if (emptyTranslations.length) {
    const refs = emptyTranslations
      .map(row => typeof row.ref === 'string' ? row.ref : '')
      .filter(Boolean);
    addIssue(result, '확인 필요', '번역 누락 후보', relative,
      `${emptyTranslations.length}행의 trans가 비어 있음${refs.length ? ` (예: ${refs.slice(0, 8).join(', ')}${refs.length > 8 ? ', …' : ''})` : ''}`);
  }

  rows.forEach((row, index) => {
    const rowNumber = index + 1;
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      addIssue(result, '오류', '빈 행 또는 잘못된 행', relative, `행 ${rowNumber}: 객체가 아님`, rowNumber);
      return;
    }
    const ref = typeof row.ref === 'string' ? row.ref.trim() : '';
    for (const field of ['ref', 'trans', 'words']) {
      if (!(field in row)) {
        addIssue(result, '오류', '필수 필드 누락', relative, `행 ${rowNumber}${ref ? ` (${ref})` : ''}: ${field}`, rowNumber);
      }
    }
    if ('trans' in row && typeof row.trans !== 'string') {
      addIssue(result, '오류', '잘못된 trans 필드', relative, `행 ${rowNumber}${ref ? ` (${ref})` : ''}: 문자열이 아님`, rowNumber);
    }
    if (!ref) {
      addIssue(result, '오류', 'ID 누락', relative, `행 ${rowNumber}: ref가 비어 있음`, rowNumber);
    } else {
      const previous = result.refs.get(ref);
      if (previous) {
        addIssue(result, '오류', '중복 ref', relative, `${ref} (처음: ${previous.file}, 행 ${previous.row})`, rowNumber);
      } else {
        result.refs.set(ref, { file: relative, row: rowNumber });
      }
      const contentKey = stable(row, true);
      const duplicateContent = result.contents.get(contentKey);
      if (duplicateContent && duplicateContent.ref !== ref) {
        addIssue(result, '확인 필요', '중복 행 후보', relative,
          `${ref}와 내용 동일 (${duplicateContent.ref}, ${duplicateContent.file})`, rowNumber);
      } else if (!duplicateContent) {
        result.contents.set(contentKey, { ref, file: relative });
      }
    }
    if (typeof row.id === 'string' && row.id.trim()) {
      const previous = result.ids.get(row.id);
      if (previous) {
        addIssue(result, '오류', '중복 id', relative, `${row.id} (처음: ${previous.file}, 행 ${previous.row})`, rowNumber);
      } else {
        result.ids.set(row.id, { file: relative, row: rowNumber });
      }
    }
    if (!Array.isArray(row.words)) {
      if ('words' in row) addIssue(result, '오류', '잘못된 words 필드', relative, `행 ${rowNumber}: 배열이 아님`, rowNumber);
    } else if (row.words.length === 0) {
      addIssue(result, '확인 필요', '빈 단어 배열', relative, `행 ${rowNumber}${ref ? ` (${ref})` : ''}`, rowNumber);
    } else {
      row.words.forEach((word, wordIndex) => {
        if (!word || typeof word !== 'object' || Array.isArray(word)) {
          addIssue(result, '오류', '잘못된 단어 항목', relative,
            `행 ${rowNumber}${ref ? ` (${ref})` : ''}, 단어 ${wordIndex + 1}: 객체가 아님`, rowNumber);
        } else if (typeof word.g !== 'string' || !word.g.trim()) {
          addIssue(result, '오류', '원문 단어 누락', relative,
            `행 ${rowNumber}${ref ? ` (${ref})` : ''}, 단어 ${wordIndex + 1}: g`, rowNumber);
        }
      });
    }
    if (Array.isArray(row.words)) {
      const joined = row.words.map(word => (word && typeof word.g === 'string') ? word.g : '').join('');
      const hit = NOT_ORIGINAL.find(([re]) => re.test(joined));
      if (hit) addIssue(result, '오류', '원문 아닌 줄', relative, `행 ${rowNumber}${ref ? ` (${ref})` : ''}: ${hit[1]}`, rowNumber);
    }
    checkBlankStrings(row, result, relative, ref, rowNumber);
  });
  checkSequence(rows, result, relative);
}

const files = walk(dataRoot).sort();
for (const file of files) inspectFile(file);

const works = [...workResults.entries()].sort(([a], [b]) => a.localeCompare(b));
const allIssues = works.flatMap(([, result]) => result.issues);
const errorCount = allIssues.filter(issue => issue.severity === '오류').length;
const reviewCount = allIssues.filter(issue => issue.severity === '확인 필요').length;
const sourceOnlyFileCount = works.reduce((sum, [, result]) => sum + result.sourceOnlyFiles.length, 0);
const sourceOnlyRowCount = works.reduce((sum, [, result]) => sum + result.sourceOnlyRows, 0);
const lines = [
  '# 원문 데이터 검사 결과',
  '',
  '> 검사기는 `data/<언어>/<작품>/data-lines*.js`만 읽었습니다. 원문 데이터는 수정하지 않았습니다.',
  '> 빈 선택 필드, 번호 공백, 빈 단어 배열, 내용이 같은 행은 판본·구성에 따른 정상 사례일 수 있어 확인 항목으로 분류했습니다.',
  '',
  `- 검사 파일: ${files.length}개`,
  `- 데이터 행: ${works.reduce((sum, [, result]) => sum + result.rows, 0).toLocaleString('ko-KR')}개`,
  `- 오류: ${errorCount}건`,
  `- 확인 필요: ${reviewCount}건`,
  `- 원문 전용(파일 전체 trans 공란): ${sourceOnlyFileCount}개 파일, ${sourceOnlyRowCount.toLocaleString('ko-KR')}행`,
  '',
  '## 작품별 요약',
  '',
  '| 데이터 경로 | 파일 | 행 | 오류 | 확인 필요 | 원문 전용 파일/행 |',
  '|---|---:|---:|---:|---:|---:|',
];

for (const [work, result] of works) {
  const errors = result.issues.filter(issue => issue.severity === '오류').length;
  const reviews = result.issues.filter(issue => issue.severity === '확인 필요').length;
  lines.push(`| \`${work}\` | ${result.files} | ${result.rows} | ${errors} | ${reviews} | ${result.sourceOnlyFiles.length}/${result.sourceOnlyRows} |`);
}

lines.push('', '## 발견 항목', '');
if (!allIssues.length) {
  lines.push('발견된 항목이 없습니다.');
}
for (const [work, result] of works) {
  if (!result.issues.length && !result.sourceOnlyFiles.length) continue;
  lines.push(`### ${work}`, '');
  if (result.sourceOnlyFiles.length) {
    lines.push(`**원문 전용** — ${result.sourceOnlyFiles.length}개 파일, ${result.sourceOnlyRows}행. 해당 파일은 모든 행의 \`trans\`가 비어 있어 오류로 집계하지 않았습니다. 자세한 행 수는 작품별 요약을 참고하세요.`);
    lines.push('');
  }
  const issuesByFile = new Map();
  for (const issue of result.issues) {
    if (!issuesByFile.has(issue.file)) issuesByFile.set(issue.file, []);
    issuesByFile.get(issue.file).push(issue);
  }
  for (const [file, issues] of [...issuesByFile.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    lines.push(`#### \`${file}\``, '');
    for (const issue of issues) {
      lines.push(`- **${issue.severity} · ${issue.type}** — ${issue.detail}`);
    }
    lines.push('');
  }
}

mkdirSync(path.dirname(reportPath), { recursive: true });
writeFileSync(reportPath, `${lines.join('\n').trimEnd()}\n`, 'utf8');
console.log(`검사 완료: ${files.length}개 파일, ${errorCount}개 오류, ${reviewCount}개 확인 항목`);
console.log(`원문 전용: ${sourceOnlyFileCount}개 파일, ${sourceOnlyRowCount}개 행`);
console.log(`보고서: ${posix(path.relative(root, reportPath))}`);
if (errorCount) process.exitCode = 1;
