// 정적 페이지의 <title>·<meta name="description"> 문구 만들기 (운영자 2026-12-22: 검색 콘솔에 나온 질의 — "iliad in ancient greek",
// "psalm 1 hebrew", "pro caelio", LXX·Vulgate·이탈리아어 페이지 — 에 맞춰 원문 언어 + 번역 + 학습 기능 낱말이 자연스럽게 들어가게).
// build_seo_pages.mjs 가 부른다. 원칙
//  · 그 페이지에 실제로 있는 것만 쓴다: 번역이 없으면 '번역'을, 단어 분석이 없으면 '분석'을 문구에 넣지 않는다.
//  · 제목은 검색 결과에서 안 잘리게 폭 62(영문 1, 한자·한글 2) 안. 긴 문구부터 차례로 짧은 문구로 내려간다.
//  · 설명은 앞에 핵심 낱말(작품·원문 언어·번역·단어 분석), 뒤에 그 페이지만의 문장(권 요약·작품 소개)을 158 안에서.
//  · 한국어가 아닌 문구에는 한글을 넣지 않는다.
const WIDE = /[\u1100-\u11ff\u3000-\u303f\u3130-\u318f\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;
export const wlen = t => [...String(t)].reduce((n, c) => n + (WIDE.test(c) ? 2 : 1), 0);

// 작품 → 원문 언어 종류. 70인역(lxx…)·불가타(vg…)는 성경 표준 이름이 검색어이므로 따로 둔다
export function kindOf(key, w) {
  if (/^lxx/.test(key)) return 'lxx';
  if (/^vg/.test(key)) return 'vg';
  if (w.lang === 'he') return 'he';
  if (w.lang === 'grc') return /코이네/.test(w.langName || '') ? 'koine' : 'grc';
  if (w.lang === 'la') return 'la';
  if (w.lang === 'zh-Hant' || w.lang === 'ko-Hani') return 'zh';
  return 'other';
}

// 언어별 표. title[종류] = '원문' 구(other 는 언어 이름을 받는 함수). tr / parse / parseS = 기능 이름. tand·tsep = 제목 안 나열, and·sep = 설명 안 나열
const P = {
  en: { and: ' and ', sep: ', ', tand: ' & ', tsep: ', ', colon: ': ', stop: '.', po: ' (', pc: ')', gap: ' ',
    title: { grc: 'Ancient Greek Text', koine: 'Koine Greek Text', lxx: 'Septuagint (LXX) Greek Text', he: 'Hebrew Text', la: 'Latin Text', vg: 'Latin Vulgate Text', zh: 'Literary Chinese Text', other: n => `${n} Text` },
    text: { grc: 'Ancient Greek text', koine: 'Koine Greek text', lxx: 'Septuagint (LXX) Greek text', he: 'Hebrew text', la: 'Latin text', vg: 'Latin Vulgate text', zh: 'Literary Chinese text', other: n => `${n} text` },
    tr: 'English Translation', parse: 'Word-by-Word Parsing', parseS: 'Parsing', dtr: 'English translation', dparse: 'word-by-word parsing', plain: 'for close reading' },
  it: { and: ' e ', sep: ', ', tand: ' e ', tsep: ', ', colon: ': ', stop: '.', po: ' (', pc: ')', gap: ' ',
    title: { grc: 'testo greco antico', koine: 'testo greco koinè', lxx: 'testo greco dei Settanta (LXX)', he: 'testo ebraico', la: 'testo latino', vg: 'testo latino della Vulgata', zh: 'testo in cinese classico', other: n => `testo in ${n.toLowerCase()}` },
    tr: 'traduzione', parse: 'analisi parola per parola', parseS: 'analisi' },
  es: { and: ' y ', sep: ', ', tand: ' y ', tsep: ', ', colon: ': ', stop: '.', po: ' (', pc: ')', gap: ' ',
    title: { grc: 'texto en griego antiguo', koine: 'texto en griego koiné', lxx: 'texto griego de los LXX (Septuaginta)', he: 'texto en hebreo', la: 'texto en latín', vg: 'texto en latín de la Vulgata', zh: 'texto en chino clásico', other: n => `texto en ${n.toLowerCase()}` },
    tr: 'traducción', parse: 'análisis palabra por palabra', parseS: 'análisis' },
  pt: { and: ' e ', sep: ', ', tand: ' e ', tsep: ', ', colon: ': ', stop: '.', po: ' (', pc: ')', gap: ' ',
    title: { grc: 'texto em grego antigo', koine: 'texto em grego koiné', lxx: 'texto grego da Septuaginta (LXX)', he: 'texto em hebraico', la: 'texto em latim', vg: 'texto em latim da Vulgata', zh: 'texto em chinês clássico', other: n => `texto em ${n.toLowerCase()}` },
    tr: 'tradução', parse: 'análise palavra por palavra', parseS: 'análise' },
  fr: { and: ' et ', sep: ', ', tand: ' et ', tsep: ', ', colon: ' : ', stop: '.', po: ' (', pc: ')', gap: ' ',
    title: { grc: 'texte en grec ancien', koine: 'texte en grec koinè', lxx: 'texte grec de la Septante (LXX)', he: 'texte en hébreu', la: 'texte en latin', vg: 'texte latin de la Vulgate', zh: 'texte en chinois classique', other: n => `texte en ${n.toLowerCase()}` },
    tr: 'traduction', parse: 'analyse mot à mot', parseS: 'analyse' },
  de: { and: ' und ', sep: ', ', tand: ' und ', tsep: ', ', colon: ': ', stop: '.', po: ' (', pc: ')', gap: ' ',
    title: { grc: 'Text auf Altgriechisch', koine: 'Text auf Koine-Griechisch', lxx: 'Septuaginta-Text (LXX, Griechisch)', he: 'Text auf Hebräisch', la: 'Text auf Latein', vg: 'Vulgata-Text (Latein)', zh: 'Text auf Klassisch-Chinesisch', other: n => `Text auf ${n}` },
    tr: 'Übersetzung', parse: 'Wort-für-Wort-Analyse', parseS: 'Analyse' },
  ru: { and: ' и ', sep: ', ', tand: ' и ', tsep: ', ', colon: ': ', stop: '.', po: ' (', pc: ')', gap: ' ',
    title: { grc: 'текст на древнегреческом', koine: 'текст на койне', lxx: 'греческий текст Септуагинты (LXX)', he: 'текст на иврите', la: 'текст на латыни', vg: 'латинский текст Вульгаты', zh: 'текст на классическом китайском', other: n => `текст: ${n.toLowerCase()}` },
    tr: 'перевод', parse: 'пословный разбор', parseS: 'разбор' },
  'zh-Hans': { and: '与', sep: '、', tand: '与', tsep: '、', colon: '：', stop: '。', po: '（', pc: '）', gap: '',
    title: { grc: '古希腊语原文', koine: '通用希腊语原文', lxx: '七十士译本（LXX）希腊语原文', he: '希伯来语原文', la: '拉丁语原文', vg: '拉丁文武加大译本原文', zh: '文言文原文', other: n => `${n}原文` },
    tr: '译文', parse: '逐词分析', parseS: '逐词分析' },
  'zh-Hant': { and: '與', sep: '、', tand: '與', tsep: '、', colon: '：', stop: '。', po: '（', pc: '）', gap: '',
    title: { grc: '古希臘語原文', koine: '通用希臘語原文', lxx: '七十士譯本（LXX）希臘語原文', he: '希伯來語原文', la: '拉丁語原文', vg: '拉丁文武加大譯本原文', zh: '文言文原文', other: n => `${n}原文` },
    tr: '譯文', parse: '逐詞分析', parseS: '逐詞分析' },
  ko: { and: ', ', sep: ', ', tand: '·', tsep: '·', colon: ': ', stop: '.', po: '(', pc: ')', gap: ' ',
    title: { grc: '그리스어 원문', koine: '코이네 그리스어 원문', lxx: '70인역 그리스어 원문', he: '히브리어 원문', la: '라틴어 원문', vg: '불가타 라틴어 원문', zh: '한문 원문', other: n => `${n} 원문` },
    tr: '번역', parse: '단어 분석', parseS: '단어 분석' }
};
// 설명 끝에 붙이는 한 줄(작품 소개가 없을 때). 앱은 무료이고 가입 없이 쓴다
export const APP = { en: 'Free study app, no sign-up needed.', ko: '무료 학습 앱, 가입 없이 쓸 수 있어요.', it: 'App di studio gratuita, senza registrazione.', es: 'App de estudio gratuita, sin registro.', pt: 'App de estudo gratuito, sem cadastro.', fr: 'Application d’étude gratuite, sans inscription.', de: 'Kostenlose Lern-App, ohne Anmeldung.', ru: 'Бесплатное учебное приложение, без регистрации.', 'zh-Hans': '免费学习应用，无需注册。', 'zh-Hant': '免費學習應用程式，無需註冊。' };
export const SECT = { en: '{0} sections.', ko: '{0}개 수록.', it: '{0} sezioni.', es: '{0} secciones.', pt: '{0} seções.', fr: '{0} sections.', de: '{0} Abschnitte.', ru: 'Разделов: {0}.', 'zh-Hans': '共 {0} 部分。', 'zh-Hant': '共 {0} 部分。' };
const SHORT = { lxx: 'grc', vg: 'la' };
const phrase = (p, kind, name) => {
  // 한국어는 '아티카 그리스어 원문'처럼 갈래까지 쓴다
  if (p === P.ko && name) return name + ' 원문';
  const f = p.title[kind] || p.title.other; return typeof f === 'function' ? f(name || '') : f;
};
const joinList = (a, sep, and) => a.length < 2 ? a.join('') : a.slice(0, -1).join(sep) + and + a[a.length - 1];

// 문장 끝(. ! ? 。) 에서, 안 되면 낱말(공백) 끝에서 자르고 '…'. n 은 wlen 기준
export function clipTo(t, n) {
  t = String(t || '').replace(/\s+/g, ' ').trim(); if (wlen(t) <= n) return t;
  let cut = '', w = 0; for (const c of t) { const cw = WIDE.test(c) ? 2 : 1; if (w + cw > n - 1) break; cut += c; w += cw; }
  const m = cut.match(/^[\s\S]*[.!?。！？](?=\s|$)/); if (m && wlen(m[0]) > n * 0.55) return m[0];
  const sp = cut.lastIndexOf(' ');
  const base = WIDE.test(cut.slice(-1)) || sp < cut.length * 0.6 ? cut : cut.slice(0, sp);
  return base.replace(/[,;:·—–、，；：-]+$/, '') + '…';
}

// 제목: 머리말(작품·장 이름) — 원문 구, 번역, 분석 | Unstolen. 긴 것부터 짧은 것으로 내려가 폭 안에 드는 첫 문구
export function titleOf(ui, { head, kind, name, tr, parse, max = 68, brand = 'Unstolen' }) {
  const p = P[ui] || P.en, Ts = [phrase(p, kind, name)], seen = new Set();
  if (SHORT[kind]) Ts.push(phrase(p, SHORT[kind], name));   // 머리말에 LXX·Vulgate 가 이미 있으면 짧은 원문 구로 내려간다
  for (const f of [[1, 1, p.parse], [1, 1, p.parseS], [1, 1, 0], [1, 0, p.parseS], [1, 0, 0]]) {
    for (const T of Ts) {
      const l = [T, tr && f[1] && p.tr, parse && f[2]].filter(Boolean), k = l.join('|'); if (seen.has(k)) continue; seen.add(k);
      const s = `${head} — ${joinList(l, p.tsep, p.tand)} | ${brand}`;
      if (wlen(s) <= max) return s;
    }
  }
  return `${head} | ${brand}`;
}

// 설명: 앞에 핵심 낱말 한 문장, 뒤에 그 페이지만의 문장(extra). 전체 폭 max 안에서 문장·낱말 끝에서 자른다
export function descOf(ui, { head, kind, name, tr, parse, author, extra, max = 158 }) {
  const p = P[ui] || P.en;
  const tf = p.text && (p.text[kind] || p.text.other), text = ui === 'en' ? (typeof tf === 'function' ? tf(name || '') : tf) : phrase(p, kind, name);
  const items = [text, tr && (ui === 'en' ? p.dtr : p.tr), parse && (ui === 'en' ? p.dparse : p.parse)].filter(Boolean);
  const au = author ? `${p.po}${author}${p.pc}` : '';
  const lead = `${head}${au}${p.colon}${items.length === 1 && ui === 'en' ? `${text} ${p.plain}` : joinList(items, p.sep, p.and)}${p.stop}`;
  const ex = String(extra || '').replace(/\s+/g, ' ').trim();
  const room = max - wlen(lead) - 1;
  if (!ex || room < 36) return clipTo(lead, max);
  return lead + p.gap + clipTo(ex, room);
}
