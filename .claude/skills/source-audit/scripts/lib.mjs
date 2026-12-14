// 데이터 파일 읽기 공용 함수: window.* 배열(또는 배열을 담은 객체)을 행 목록으로 모은다
import fs from 'node:fs'; import vm from 'node:vm';
export function loadRows(file) {
  const ctx = { window: {} }; ctx.self = ctx.window; vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx);
  const out = []; const take = v => { if (Array.isArray(v)) out.push(...v); else if (v && typeof v === 'object') for (const k of Object.keys(v)) if (Array.isArray(v[k])) out.push(...v[k]); };
  Object.values(ctx.window).forEach(take); for (const k of Object.keys(ctx)) if (k !== 'window' && k !== 'self') take(ctx[k]); return out;
}
export const lineText = r => r.words ? r.words.map(w => w.g).join(' ') : (r.text || '');
export const refKey = r => { const m = String(r.ref || '').match(/(\d+)[.:](\d+)\s*$/); return m ? m[1] + '.' + m[2] : null; };
// TEI(Perseus·OGL) 운문: <div subtype="book|Book" n="권"> 안의 <l n="행">. n이 없는 행은 앞 행+1
export async function teiLines(url) {
  const t = await (await fetch(url, { headers: { 'User-Agent': 'text-compare/1.0' } })).text(); const map = new Map();
  for (const b of t.split(/<div(?=[^>]*subtype="book")/i).slice(1)) { const bn = (b.match(/^[^>]*\bn="(\d+)"/) || [])[1]; let last = 0;
    for (const m of b.matchAll(/<l\b([^>]*)>([\s\S]*?)<\/l>/g)) { const n = (m[1].match(/\bn="(\d+)/) || [])[1]; last = n ? +n : last + 1;
      map.set(bn + '.' + last, m[2].replace(/<note[\s\S]*?<\/note>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()); } }
  return map;
}
