// 앱 밖 문구 모으기 → i18n/keys-pages.json(정책 페이지, 번역은 i18n/pages/<언어>.json — 배포 때만 씀)
//                     i18n/keys-covers.json(표지 그림 정보, 번역은 앱 사전 i18n/<언어>.json 에 함께)
//   1) 정책 페이지(about·privacy·contact·terms·refund·security.html)
//      번역 단위는 문단 하나(h1·h2·p·td·th·li 등의 속 HTML 통째, 링크 태그 포함). 조각으로 나누면 어순이 깨지기 때문.
//      문단 밖에 남은 글자(메뉴 링크 등)와 title·content 속성은 조각 단위.
//      build_public.mjs 가 이 사전으로 /<언어>/about.html 등을 만든다(translatePage).
//   2) 서재 책 표지 그림 정보(img/covers/covers.js 의 title·artist·holder, 연도는 숫자를 {0}으로 바꾼 틀) — 앱이 표지 명패를 그릴 때 SJ_t 로 바꾼다
// 문구를 바꾸면 다시 돌리고, 새 키를 9개 언어 사전에 채운 뒤 node scripts/i18n_build.mjs (빠진 키를 알려 준다)
//   node scripts/i18n_harvest_pages.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HANGUL = /[가-힣]/;
export const POLICY_PAGES = ['about.html', 'privacy.html', 'contact.html', 'terms.html', 'refund.html', 'security.html', 'pricing.html'];
export const normText = s => s.replace(/\s+/g, ' ').trim();
const BLOCK = /<(title|h1|h2|h3|p|li|td|th|dt|dd|figcaption|caption)\b([^>]*)>([\s\S]*?)<\/\1>/g;
const ATTR = /(\s(?:content|title|alt|aria-label)=")([^"]*)(")/g;
const NUM = /(?<!\d)\d+(?![\d])/g;
export const yearTpl = s => { let k = 0; return s.replace(NUM, () => '{' + (k++) + '}'); };

// 페이지 HTML 의 한국어를 사전 D 로 바꾼다. 못 찾은 것은 miss 에 모은다(키 모으기에도 같은 함수를 쓴다)
export function translatePage(html, D, miss = new Set()) {
  const T = s => {   // 앞뒤 공백은 그대로 둔다
    const k = normText(s); if (!HANGUL.test(k)) return s;
    if (D && D[k] != null) return s.match(/^\s*/)[0] + D[k] + s.match(/\s*$/)[0];
    miss.add(k); return s;
  };
  const frag = h => h.replace(/(^|>)([^<]+)(?=<|$)/g, (a, p, t) => p + T(t));
  // 문단 통째로 번역하되, 긴 주소가 든 링크가 많은 칸(출처 표)은 글자 조각마다 번역한다(사전에 긴 주소를 언어마다 되풀이하지 않게)
  const unit = inner => { const text = inner.replace(/<[^>]+>/g, ''); if (!HANGUL.test(text)) return inner; return inner.length <= text.length * 1.6 + 20 ? T(inner) : frag(inner); };
  const parts = html.split(/(<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<!--[\s\S]*?-->)/);
  for (let i = 0; i < parts.length; i += 2) {
    const held = [];   // 바꾼 문단은 잠시 가려 두고, 문단 밖 글자 조각·속성만 따로 바꾼다
    let s = parts[i].replace(BLOCK, (all, tag, attrs, inner) => { held.push(`<${tag}${attrs.replace(ATTR, (a, p, v, q) => p + T(v) + q)}>${unit(inner)}</${tag}>`); return '\u0000' + (held.length - 1) + '\u0000'; });
    s = s.replace(/>([^<\u0000]+)(?=<|\u0000)/g, (all, t) => '>' + T(t)).replace(/<[a-z][^>]*>/gi, tag => tag.replace(ATTR, (a, p, v, q) => p + T(v) + q));
    parts[i] = s.replace(/\u0000(\d+)\u0000/g, (a, n) => held[+n]);
  }
  return parts.join('');
}
export function readCovers(root) {
  const src = fs.readFileSync(path.join(root, 'img', 'covers', 'covers.js'), 'utf8'), i = src.indexOf('window.__COVERS = ');
  return JSON.parse(src.slice(i + 'window.__COVERS = '.length).trim().replace(/;\s*$/, ''));
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const save = (name, set) => { const list = [...set].sort((a, b) => a.localeCompare(b, 'ko')); fs.writeFileSync(path.join(ROOT, 'i18n', name), JSON.stringify(list, null, 0).replace(/","/g, '",\n"') + '\n'); console.log(`i18n/${name}: ${list.length}개`); };
  const pages = new Set();
  for (const f of POLICY_PAGES) translatePage(fs.readFileSync(path.join(ROOT, f), 'utf8'), null, pages);
  const covers = new Set(['표지']);
  for (const c of Object.values(readCovers(ROOT))) {
    for (const f of ['name', 'title', 'artist', 'holder']) if (c[f] && HANGUL.test(c[f])) covers.add(normText(c[f]));
    if (c.year && HANGUL.test(c.year)) covers.add(yearTpl(normText(c.year)));
  }
  save('keys-pages.json', pages); save('keys-covers.json', covers);
}
