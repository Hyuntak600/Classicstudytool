// 글꼴을 사이트에 직접 올리기(운영자 2026-12-18: "글꼴 직접 올려줘").
// Google Fonts 에서 woff2(글자 구역별 조각, unicode-range)를 받아 fonts/<글꼴>/ 에 두고, fonts/<묶음>.css 를 만든다.
// 방문자 브라우저는 Google 에 요청하지 않는다. 글꼴은 모두 SIL OFL 1.1 — 각 폴더에 OFL.txt 를 같이 둔다.
// 다시 받기: node scripts/fetch_fonts.mjs   (프록시 환경이면 NODE_USE_ENV_PROXY=1)
// 묶음: ui(앱·정책 페이지 기본) · greek · latin · hebrew · chinese(작품 화면에 처음 들어갈 때 shell.html loadFontGroup 이 읽음)
import fs from 'fs'; import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), OUT = path.join(ROOT, 'fonts');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';   // woff2 + unicode-range 조각을 받으려면 최신 브라우저로 물어야 한다
const B = {
  ui: 'EB+Garamond:ital,wght@0,400..600;1,400..600&family=Noto+Serif+KR:wght@400..700&family=Noto+Serif+TC:wght@400..700&family=Noto+Sans+KR:wght@400..700',
  greek: 'Cardo:wght@400;700&family=Gentium+Book+Plus:ital,wght@0,400;0,700;1,400;1,700&family=Cormorant+Garamond:ital,wght@0,400..700;1,400..700&family=Old+Standard+TT:ital,wght@0,400;0,700;1,400&family=Alegreya:ital,wght@0,400..900;1,400..900&family=GFS+Didot&family=GFS+Neohellenic&family=Tinos:ital,wght@0,400;0,700;1,400;1,700&family=Noto+Serif:ital,wght@0,400..700;1,400..700',
  latin: 'UnifrakturMaguntia&family=MedievalSharp&family=Cinzel:wght@400..700&family=IM+Fell+English&family=Cormorant+Garamond:ital,wght@0,400..700;1,400..700&family=Old+Standard+TT:ital,wght@0,400;0,700;1,400&family=Marcellus&family=Uncial+Antiqua&family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=Herr+Von+Muellerhoff',
  hebrew: 'Frank+Ruhl+Libre:wght@400..700&family=Noto+Serif+Hebrew:wght@400..700&family=Cardo:wght@400;700&family=David+Libre:wght@400;500;700&family=Gveret+Levin&family=Suez+One&family=Rubik:wght@400..700&family=Heebo:wght@400..700&family=Miriam+Libre:wght@400;700&family=Alef:wght@400;700',
  chinese: 'Noto+Serif+SC:wght@400..700&family=Noto+Serif+TC:wght@400..700&family=ZCOOL+XiaoWei&family=Ma+Shan+Zheng&family=Zhi+Mang+Xing&family=Long+Cang&family=Liu+Jian+Mao+Cao&family=ZCOOL+QingKe+HuangYou'
};
const get = async (u, bin) => { for (let t = 0; t < 4; t++) { try { const r = await fetch(u, { headers: { 'User-Agent': UA } }); if (r.status === 404) return null; if (!r.ok) throw new Error(r.status + ' ' + u); return bin ? Buffer.from(await r.arrayBuffer()) : await r.text(); } catch (e) { if (t === 3) throw e; await new Promise(r => setTimeout(r, 800 * (t + 1))); } } };
const slug = f => f.toLowerCase().replace(/[^a-z0-9]/g, '');
const jobs = new Map(), fams = new Set();
for (const [name, q] of Object.entries(B)) {
  let css = await get('https://fonts.googleapis.com/css2?family=' + q + '&display=swap');
  css = css.replace(/\/\*[^*]*\*\/\s*/g, '').replace(/@font-face \{([^}]*)\}/g, (m, body) => {
    const fam = (/font-family: '([^']+)'/.exec(body) || [])[1]; fams.add(fam);
    return m.replace(/url\((https:\/\/fonts\.gstatic\.com\/s\/[^/]+\/[^/]+\/([^)]+))\)/, (_, u, file) => {
      const rel = slug(fam) + '/' + file.replace(/[^A-Za-z0-9._-]/g, '_'); jobs.set(rel, u); return 'url(' + rel + ')';
    });
  });
  fs.writeFileSync(path.join(OUT, name + '.css'), '/* scripts/fetch_fonts.mjs 가 만든 파일 — 손으로 고치지 말 것. 글꼴: SIL OFL 1.1 (각 폴더 OFL.txt) */\n' + css.trim() + '\n');
}
const list = [...jobs], CONC = 12; let done = 0, got = 0;
async function worker() { while (list.length) { const [rel, u] = list.shift(), f = path.join(OUT, rel); if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, await get(u, true)); got++; } done++; if (done % 200 === 0) console.log(done + '/' + jobs.size); } }
await Promise.all(Array.from({ length: CONC }, worker));
for (const fam of fams) {
  const d = path.join(OUT, slug(fam)), lic = path.join(d, 'OFL.txt'); if (fs.existsSync(lic)) continue;
  const t = await get('https://raw.githubusercontent.com/google/fonts/main/ofl/' + slug(fam) + '/OFL.txt') || await get('https://raw.githubusercontent.com/googlefonts/' + slug(fam) + '/main/OFL.txt');   // Tinos 처럼 google/fonts 에 OFL.txt 가 없으면 글꼴 자체 저장소 if (!t) { console.warn('OFL.txt 없음: ' + fam); continue; }
  fs.writeFileSync(lic, t);
}
// 이제 안 쓰는 조각 지우기(글꼴이 새 판으로 바뀐 경우)
const keep = new Set(jobs.keys()); let rm = 0;
for (const d of fs.readdirSync(OUT, { withFileTypes: true })) if (d.isDirectory()) for (const f of fs.readdirSync(path.join(OUT, d.name))) { const rel = d.name + '/' + f; if (f.endsWith('.woff2') && !keep.has(rel)) { fs.unlinkSync(path.join(OUT, rel)); rm++; } }
console.log(`글꼴 ${fams.size}개, 조각 ${jobs.size}개 (새로 받음 ${got}, 지움 ${rm})`);
