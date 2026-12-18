// 히브리어 성경 테아밈(악센트) 층 만들기.
// 사용: node scripts/build_teamim.mjs <morphhb/wlc 폴더>
//   그 폴더에는 https://github.com/openscriptures/morphhb 의 wlc/*.xml (Gen.xml … Mal.xml) 이 있어야 한다.
// 출력: data/hebrew/<책>/teamim.js — 우리 데이터의 낱말 순서에 맞춘 '악센트 붙은 형태'만 담는다.
//   본문(Westminster Leningrad Codex)은 퍼블릭 도메인. OSHB 의 lemma·morph·n 속성(CC BY 4.0)은 쓰지 않는다.
//   그래도 OSHB 파일에서 가져왔으므로 OSHB 가 요구하는 출처 문구를 파일 머리에 적는다(docs/hebrew-teamim-source.md).
// 맞추는 방법: 양쪽에서 악센트(U+0591–U+05AF)·메텍(U+05BD)·형태소 구분 '/'·마켑을 지운 글자가 같으면 같은 낱말.
//   우리 낱말 하나 = OSHB 토큰 하나 이상(마켑으로 이어진 낱말). 안 맞으면 OSHB 쪽 토큰을 3개까지 건너뛰어 본다(케티브 등).
//   끝내 안 맞는 낱말은 '_' 로 두고, 앱은 원래 낱말을 그대로 보인다. 악센트를 만들어 넣지는 않는다.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const OS = process.argv[2];
if (!OS || !fs.existsSync(path.join(OS, 'Gen.xml'))) { console.error('morphhb wlc 폴더를 주세요 (Gen.xml 이 있는 곳)'); process.exit(1); }
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MAP = { genesis: 'Gen', exodus: 'Exod', leviticus: 'Lev', numbers: 'Num', deuteronomy: 'Deut', joshua: 'Josh', judges: 'Judg', ruth: 'Ruth', samuela: '1Sam', samuelb: '2Sam', kingsa: '1Kgs', kingsb: '2Kgs', chroniclesa: '1Chr', chroniclesb: '2Chr', ezra: 'Ezra', nehemiah: 'Neh', esther: 'Esth', job: 'Job', psalms: 'Ps', proverbs: 'Prov', ecclesiastes: 'Eccl', song: 'Song', isaiah: 'Isa', jeremiah: 'Jer', lamentations: 'Lam', ezekiel: 'Ezek', daniel: 'Dan', hosea: 'Hos', joel: 'Joel', amos: 'Amos', obadiah: 'Obad', jonah: 'Jonah', micah: 'Mic', nahum: 'Nah', habakkuk: 'Hab', zephaniah: 'Zeph', haggai: 'Hag', zechariah: 'Zech', malachi: 'Mal' };
const ACC = /[\u0591-\u05AF\u05BD]/g;
const key = s => s.normalize('NFC').replace(ACC, '').replace(/[\/\u05BE\u05C3\u05C0\s]/g, '').normalize('NFC');

function readOshb(b) {
  const s = fs.readFileSync(path.join(OS, b + '.xml'), 'utf8'), V = {};
  const re = /<verse osisID="[^.]+\.(\d+)\.(\d+)">([\s\S]*?)<\/verse>/g; let m;
  while ((m = re.exec(s))) {
    const toks = [], r2 = /<w [^>]*>([^<]*)<\/w>|<seg type="x-maqq?a?ef">־<\/seg>/g; let t;
    while ((t = r2.exec(m[3]))) {
      if (t[1] != null) toks.push({ w: t[1].replace(/\//g, '') });
      else if (toks.length) toks[toks.length - 1].maq = 1;
    }
    V[m[1] + ':' + m[2]] = toks;
  }
  return V;
}
// toks[a..b) 를 한 낱말로: 마켑이 있던 자리는 마켑으로 잇는다(OSHB 원문 그대로, NFC 하지 않음 — OSHB 안내)
const join = (toks, a, b) => toks.slice(a, b).map((x, i) => x.w + (i < b - a - 1 && x.maq ? '־' : '')).join('');

let tot = 0, ok = 0;
const report = [];
for (const dir of Object.keys(MAP)) {
  const wd = path.join(ROOT, 'data/hebrew', dir);
  if (!fs.existsSync(wd)) continue;
  const V = readOshb(MAP[dir]), out = {};
  let bt = 0, bo = 0;
  for (const f of fs.readdirSync(wd).filter(f => /^data-(book|lines)[A-Za-z]+\d*\.js$/.test(f))) {
    const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(wd, f), 'utf8'), ctx);
    const D = ctx.window.__RAW_CHAPTER_DATA || {};
    for (const k in D) for (const line of (Array.isArray(D[k]) ? D[k] : [])) {
      const mm = /(\d+):(\d+)\s*$/.exec(line.ref || ''); if (!mm) continue;
      const cv = mm[1] + ':' + mm[2]; if (out[cv]) continue;   // 장 파일과 묶음 파일에 같은 절이 있으면 한 번만
      const toks = V[cv], ws = (line.words || []).map(w => w.g || '');
      if (!toks || !ws.length) continue;
      const row = []; let j = 0;
      for (const g of ws) {
        const kg = key(g); bt++;
        let hit = -1, from = j;
        for (let skip = 0; skip <= 3 && hit < 0; skip++) {
          let jj = j + skip, kk = '';
          while (jj < toks.length && kk.length < kg.length) { kk += key(toks[jj].w); jj++; }
          if (kk === kg && kg) { hit = jj; from = j + skip; }
        }
        if (hit < 0) { row.push('_'); continue; }
        row.push(join(toks, from, hit)); j = hit; bo++;
      }
      if (row.some(x => x !== '_')) out[cv] = row.join(' ');
    }
  }
  const head = '// 테아밈(악센트) 층 — ' + dir + '. 본문: Westminster Leningrad Codex 4.20 (퍼블릭 도메인).\n'
    + '// Original work of the Open Scriptures Hebrew Bible available at https://github.com/openscriptures/morphhb (CC BY 4.0).\n'
    + '// 악센트 붙은 본문만 가져와 이 사이트 낱말 순서에 맞췄다. "_" 는 맞추지 못한 낱말. 만든 방법: scripts/build_teamim.mjs, 출처 기록: docs/hebrew-teamim-source.md\n';
  fs.writeFileSync(path.join(wd, 'teamim.js'), head + 'window.__TEAMIM = window.__TEAMIM || {};\nwindow.__TEAMIM[' + JSON.stringify(dir) + '] = ' + JSON.stringify(out).replace(/","/g, '",\n"') + ';\n');
  report.push(dir + ' ' + bo + '/' + bt);
  tot += bt; ok += bo;
}
console.log(report.join('\n'));
console.log('합계 ' + ok + '/' + tot + ' (' + (100 * ok / tot).toFixed(3) + '%)');
