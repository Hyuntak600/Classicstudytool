// 데이터 깨짐 검사(읽기만). 사용: node scan-data.mjs data [작품 폴더 이름 필터, 예: iliad]
//  ① 원문 낱말(g)에 다른 문자 섞임(그리스어 속 로마자·한글 등)  ② 원형·주요형 낱말 속 한글·로마자(뒤에 붙는 조사 "의/에서"는 정상)
//  ③ 닫는 따옴표 겹침  ④ 파일 권 번호와 ref 권 번호가 다른 행(ref를 고치면 메모·내 번역 키가 바뀌므로 마이그레이션 필요)
import fs from 'node:fs'; import path from 'node:path';
const D = process.argv[2] || 'data', only = process.argv[3]; const GR = '[\\u0370-\\u03FF\\u1F00-\\u1FFF]';
const G_BAD = { greek: /[A-Za-z가-힣ㄱ-ㆎ]/, latin: /[Ͱ-Ͽἀ-῿가-힣]/, spanish: /[Ͱ-Ͽἀ-῿가-힣]/, portuguese: /[Ͱ-Ͽἀ-῿가-힣]/, hebrew: /[A-Za-zͰ-Ͽἀ-῿가-힣]/, chinese: /[가-힣]/ };
const INSIDE = new RegExp(GR + '[A-Za-z\\uAC00-\\uD7A3]+' + GR), LATMIX = new RegExp(GR + '[A-Za-z]|[A-Za-z]' + GR), JUNK = /\b(inheritdoc|undefined|null|NaN)\b/;
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []);
const hit = { g: [], dict: [], quote: [], ref: [] }; const cnt = {};
for (const lang of Object.keys(G_BAD)) { const ld = path.join(D, lang); if (!fs.existsSync(ld)) continue;
  for (const f of walk(ld)) { const rel = path.relative(D, f).replace(/\\/g, '/'); if (only && !rel.includes('/' + only + '/')) continue; const t = fs.readFileSync(f, 'utf8'); const work = rel.split('/').slice(0, 2).join('/');
    for (const m of t.matchAll(/"(g|lemma|principalParts)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) { const [, k, v] = m;
      if (k === 'g') { if (G_BAD[lang].test(v)) { hit.g.push(rel + '  ' + v); cnt[work] = (cnt[work] || 0) + 1; } if (lang !== 'chinese' && /[’'ʼ"”]{2,}\s*$/.test(v)) hit.quote.push(rel + '  ' + v); }
      else if (lang === 'greek' && (INSIDE.test(v) || LATMIX.test(v) || JUNK.test(v))) hit.dict.push(rel + '  ' + k + ': ' + v.slice(0, 70)); }
    const fm = path.basename(f).match(/^data-lines[A-Za-z]+(\d*)\.js$/); if (fm) { const book = fm[1] || '1';
      for (const m of t.matchAll(/"ref"\s*:\s*"([^"]*?)(\d+)([.:])(\d+)"/g)) if (m[2] !== book) hit.ref.push(rel + '  ' + m[1] + m[2] + m[3] + m[4]); } } }
const show = (title, arr, n = 12) => { console.log(`■ ${title}: ${arr.length}개`); arr.slice(0, n).forEach(x => console.log('  · ' + x)); };
show('① 원문 낱말에 다른 문자', hit.g); if (Object.keys(cnt).length) console.log('  작품별: ' + JSON.stringify(cnt));
show('② 원형·주요형 낱말 속 한글·로마자', hit.dict); show('③ 닫는 따옴표 겹침', hit.quote, 4); show('④ 파일과 권 번호가 다른 ref', hit.ref, 6);
