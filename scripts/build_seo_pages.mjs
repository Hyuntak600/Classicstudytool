// 정적 SEO 페이지: 검색엔진이 읽을 수 있는 언어별 주소를 만든다. 앱(shell.html)은 한 장짜리 SPA 라 크롤러가 볼 주소가 거의 없다.
//   한국어(뿌리, 기존 주소 유지)   /library/  /<work>/  /<work>/<n>/        원문 + 한국어 번역 + 단어 뜻
//   영어                          /en/library/  /en/<work>/  /en/<work>/<n>/  원문 + 영어 단어 뜻(gloss_en 이 있는 낱말만)
//   그 밖 8개 언어(/zh/ /zh-hant/ /es/ /pt/ /ru/ /de/ /fr/ /it/)   서재·작품 페이지까지. 권 번호는 앱(shell.html?lang=…#/<work>/<n>)으로 바로 연다
// 한국어가 아닌 페이지에는 한국어 문장(행 번역·해설·한국어 뜻)을 넣지 않는다. 화면 문구는 i18n/<언어>.json(앱과 같은 사전)과 아래 S 표.
// 모든 페이지에 자기 canonical 과 서로를 가리키는 hreflang(x-default = 영어)을 단다.
// Cloudflare 무료 한도(배포 1회 파일 20,000개) 때문에 권·장 페이지는 한국어·영어만 만든다. 유료로 바꾸면 FULL 에 언어를 더한다.
// build_public.mjs 가 부른다. 작품 목록은 data/catalog.json(scripts/dump_catalog.mjs 로 만듦).
import fs from 'node:fs';
import path from 'node:path';

import { AUDIENCES, AT } from './seo_audiences.mjs';
import { titleOf, descOf, kindOf, APP, SECT, wlen } from './seo_titles.mjs';
import { HOME } from './seo_home.mjs';
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/, HANGUL = /[가-힣]/;
const joinWords = ws => ws.map(w => w.g || '').join(ws[0] && CJK.test(ws[0].g || '') ? '' : ' ').normalize('NFC');
const RTL = new Set(['he']);
const LANG_ORDER = [['he', '히브리어'], ['grc', '그리스어'], ['la', '라틴어'], ['zh-Hant', '한문'], ['ko-Hani', '한국 한문'], ['es', '스페인어'], ['pt', '포르투갈어']];

// 페이지 언어: ui = 앱 사전 코드(?lang=), dir = 주소 앞부분, hl = hreflang
const LANGS = [
  { ui: 'ko', dir: '', hl: 'ko' }, { ui: 'en', dir: 'en', hl: 'en' },
  { ui: 'zh-Hans', dir: 'zh', hl: 'zh-Hans' }, { ui: 'zh-Hant', dir: 'zh-hant', hl: 'zh-Hant' },
  { ui: 'es', dir: 'es', hl: 'es' }, { ui: 'pt', dir: 'pt', hl: 'pt' }, { ui: 'ru', dir: 'ru', hl: 'ru' },
  { ui: 'de', dir: 'de', hl: 'de' }, { ui: 'fr', dir: 'fr', hl: 'fr' }, { ui: 'it', dir: 'it', hl: 'it' }];
const FULL = new Set(['ko', 'en']);   // 권·장 페이지까지 만드는 언어
const NATIVE = { ko: '한국어', en: 'English', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文', es: 'Español', pt: 'Português', ru: 'Русский', de: 'Deutsch', fr: 'Français', it: 'Italiano' };

// 정적 페이지 전용 문구. {0}… 자리표시
const S = {
  ko: { lib: '작품 목록', libTitle: '작품 목록 — 고전·성경 원문 읽기 | Unstolen', libDesc: '히브리어·그리스어·라틴어·한문·스페인어·포르투갈어 고전과 성경 원문을 번역·단어 분석과 함께 읽는 Unstolen의 전체 작품 목록.',
    count: '원문 {0}종', workTitle: '{0} 원문 읽기 | Unstolen', workDesc: '{0} — {1} 원문을 {2}별로 읽는 학습 페이지. {3}{2} 수록.', open: '앱에서 읽기', openA: '앱에서 단어별 분석으로 읽기', tapApp: '',
    foot: '단어별 분석·해설은 AI의 도움으로 만든 참고 자료입니다. 학술 인용 전에는 사전과 비판 교감본으로 확인하세요. 원문 출처와 라이선스는 {0}에 있습니다.', langs: '다른 언어', hanKr: '한국 한문' },
  en: { lib: 'All works', libTitle: 'All works — read classical and biblical texts in the original | Unstolen', libDesc: 'Every text on Unstolen: Hebrew, Greek, Latin, Literary Chinese, Spanish and Portuguese classics and the Bible in the original language, with a free word-by-word study app.',
    count: '{0} texts', workTitle: '{0} — original text | Unstolen', workDesc: '{0}: the original {1} text, {3} sections, with a free word-by-word study app.', chTitle: '{0} — original {1} text{2} | Unstolen', chGloss: ' with word glosses', chTrTitle: '{0} — {1} text with English translation | Unstolen',
    chDesc: '{0} in the original {1}. Read it line by line, then open the study app for word-by-word grammar.', open: 'Read in the study app', openA: 'Read in the study app', tapApp: '',
    foot: 'Word glosses and notes are AI-assisted reference material. Check dictionaries and critical editions before citing in scholarly work. Sources and licenses: {0}.', langs: 'Other languages', hanKr: 'Literary Chinese (Korea)' },
  'zh-Hans': { lib: '作品目录', libTitle: '作品目录 — 阅读古典与圣经原文 | Unstolen', libDesc: 'Unstolen 全部作品：希伯来语、希腊语、拉丁语、汉文、西班牙语、葡萄牙语的古典与圣经原文，配有免费的逐词学习应用。',
    count: '原文 {0} 种', workTitle: '{0} 原文阅读 | Unstolen', workDesc: '{0}：{1}原文，共 {3} 部分，可在免费学习应用中逐词阅读。', open: '在学习应用中阅读', openA: '在学习应用中阅读', tapApp: '点击编号，即在学习应用中打开。',
    foot: '逐词分析与解说是借助 AI 生成的参考资料。学术引用前请用词典和校勘本核对。原文出处与许可：{0}。', langs: '其他语言', hanKr: '汉文（韩国）' },
  'zh-Hant': { lib: '作品目錄', libTitle: '作品目錄 — 閱讀古典與聖經原文 | Unstolen', libDesc: 'Unstolen 全部作品：希伯來語、希臘語、拉丁語、漢文、西班牙語、葡萄牙語的古典與聖經原文，附免費的逐詞學習應用程式。',
    count: '原文 {0} 種', workTitle: '{0} 原文閱讀 | Unstolen', workDesc: '{0}：{1}原文，共 {3} 部分，可在免費學習應用程式中逐詞閱讀。', open: '在學習應用程式中閱讀', openA: '在學習應用程式中閱讀', tapApp: '點選編號，即在學習應用程式中開啟。',
    foot: '逐詞分析與解說是藉助 AI 產生的參考資料。學術引用前請用辭典和校勘本核對。原文出處與授權：{0}。', langs: '其他語言', hanKr: '漢文（韓國）' },
  es: { lib: 'Todas las obras', libTitle: 'Todas las obras — textos clásicos y bíblicos en su lengua original | Unstolen', libDesc: 'Todas las obras de Unstolen: clásicos hebreos, griegos, latinos, chinos, españoles y portugueses y la Biblia en su lengua original, con una app de estudio palabra por palabra gratuita.',
    count: '{0} textos', workTitle: '{0} — texto original | Unstolen', workDesc: '{0}: el texto original en {1}, {3} secciones, con una app de estudio palabra por palabra gratuita.', open: 'Leer en la app de estudio', openA: 'Leer en la app de estudio', tapApp: 'Toca un número para abrirlo en la app de estudio.',
    foot: 'Los análisis y notas son material de referencia hecho con ayuda de IA. Antes de citar en trabajos académicos, contrasta con diccionarios y ediciones críticas. Fuentes y licencias: {0}.', langs: 'Otros idiomas', hanKr: 'Chino literario (Corea)' },
  pt: { lib: 'Todas as obras', libTitle: 'Todas as obras — textos clássicos e bíblicos no original | Unstolen', libDesc: 'Todas as obras do Unstolen: clássicos hebraicos, gregos, latinos, chineses, espanhóis e portugueses e a Bíblia no original, com um app de estudo palavra por palavra gratuito.',
    count: '{0} textos', workTitle: '{0} — texto original | Unstolen', workDesc: '{0}: o texto original em {1}, {3} seções, com um app de estudo palavra por palavra gratuito.', open: 'Ler no app de estudo', openA: 'Ler no app de estudo', tapApp: 'Toque num número para abrir no app de estudo.',
    foot: 'As análises e notas são material de referência feito com ajuda de IA. Antes de citar em trabalhos acadêmicos, confira em dicionários e edições críticas. Fontes e licenças: {0}.', langs: 'Outros idiomas', hanKr: 'Chinês literário (Coreia)' },
  ru: { lib: 'Все произведения', libTitle: 'Все произведения — классические и библейские тексты в оригинале | Unstolen', libDesc: 'Все тексты Unstolen: еврейская, греческая, латинская, китайская, испанская и португальская классика и Библия в оригинале, с бесплатным приложением для пословного разбора.',
    count: 'Текстов: {0}', workTitle: '{0} — оригинальный текст | Unstolen', workDesc: '{0}: оригинальный текст ({1}), разделов: {3}. Пословный разбор — в бесплатном учебном приложении.', open: 'Читать в учебном приложении', openA: 'Читать в учебном приложении', tapApp: 'Нажмите номер, чтобы открыть его в учебном приложении.',
    foot: 'Пословный разбор и пояснения — справочный материал, созданный с помощью ИИ. Перед научным цитированием сверяйтесь со словарями и критическими изданиями. Источники и лицензии: {0}.', langs: 'Другие языки', hanKr: 'Вэньянь (Корея)' },
  de: { lib: 'Alle Werke', libTitle: 'Alle Werke — klassische und biblische Texte im Original | Unstolen', libDesc: 'Alle Texte auf Unstolen: hebräische, griechische, lateinische, chinesische, spanische und portugiesische Klassiker und die Bibel im Original, mit einer kostenlosen Lern-App Wort für Wort.',
    count: '{0} Texte', workTitle: '{0} — Originaltext | Unstolen', workDesc: '{0}: der Originaltext ({1}), {3} Abschnitte, mit einer kostenlosen Lern-App Wort für Wort.', open: 'In der Lern-App lesen', openA: 'In der Lern-App lesen', tapApp: 'Tippe auf eine Nummer, um sie in der Lern-App zu öffnen.',
    foot: 'Wortanalysen und Erläuterungen sind mit KI-Hilfe erstelltes Referenzmaterial. Vor wissenschaftlichem Zitieren mit Wörterbüchern und kritischen Ausgaben prüfen. Quellen und Lizenzen: {0}.', langs: 'Andere Sprachen', hanKr: 'Schriftchinesisch (Korea)' },
  fr: { lib: 'Toutes les œuvres', libTitle: 'Toutes les œuvres — textes classiques et bibliques en version originale | Unstolen', libDesc: 'Toutes les œuvres d’Unstolen : classiques hébreux, grecs, latins, chinois, espagnols et portugais et la Bible dans la langue originale, avec une application d’étude mot à mot gratuite.',
    count: '{0} textes', workTitle: '{0} — texte original | Unstolen', workDesc: '{0} : le texte original ({1}), {3} sections, avec une application d’étude mot à mot gratuite.', open: 'Lire dans l’application d’étude', openA: 'Lire dans l’application d’étude', tapApp: 'Touchez un numéro pour l’ouvrir dans l’application d’étude.',
    foot: 'Les analyses et notes sont des documents de référence produits avec l’aide de l’IA. Avant toute citation savante, vérifiez dans les dictionnaires et les éditions critiques. Sources et licences : {0}.', langs: 'Autres langues', hanKr: 'Chinois classique (Corée)' },
  it: { lib: 'Tutte le opere', libTitle: 'Tutte le opere — testi classici e biblici in lingua originale | Unstolen', libDesc: 'Tutte le opere di Unstolen: classici ebraici, greci, latini, cinesi, spagnoli e portoghesi e la Bibbia in lingua originale, con un’app di studio parola per parola gratuita.',
    count: '{0} testi', workTitle: '{0} — testo originale | Unstolen', workDesc: '{0}: il testo originale ({1}), {3} sezioni, con un’app di studio parola per parola gratuita.', open: 'Leggi nell’app di studio', openA: 'Leggi nell’app di studio', tapApp: 'Tocca un numero per aprirlo nell’app di studio.',
    foot: 'Analisi e note sono materiale di consultazione prodotto con l’aiuto dell’IA. Prima di citare in lavori accademici, verifica su dizionari ed edizioni critiche. Fonti e licenze: {0}.', langs: 'Altre lingue', hanKr: 'Cinese letterario (Corea)' }
};
// 권·장 이름. psalm = 시편류의 '편'
const UNITS = {
  ko: null,
  en: { 권: 'Book {0}', 장: 'Chapter {0}', 편: 'Chapter {0}', psalm: 'Psalm {0}', 회: 'Chapter {0}', 막: 'Act {0}', 연설: 'Speech {0}', 칸타르: 'Cantar {0}' },
  'zh-Hans': { 권: '第{0}卷', 장: '第{0}章', 편: '第{0}篇', psalm: '第{0}篇', 회: '第{0}回', 막: '第{0}幕', 연설: '第{0}篇演说', 칸타르: '第{0}歌' },
  'zh-Hant': { 권: '第{0}卷', 장: '第{0}章', 편: '第{0}篇', psalm: '第{0}篇', 회: '第{0}回', 막: '第{0}幕', 연설: '第{0}篇演說', 칸타르: '第{0}歌' },
  es: { 권: 'Libro {0}', 장: 'Capítulo {0}', 편: 'Capítulo {0}', psalm: 'Salmo {0}', 회: 'Capítulo {0}', 막: 'Acto {0}', 연설: 'Discurso {0}', 칸타르: 'Cantar {0}' },
  pt: { 권: 'Livro {0}', 장: 'Capítulo {0}', 편: 'Capítulo {0}', psalm: 'Salmo {0}', 회: 'Capítulo {0}', 막: 'Ato {0}', 연설: 'Discurso {0}', 칸타르: 'Cantar {0}' },
  ru: { 권: 'Книга {0}', 장: 'Глава {0}', 편: 'Глава {0}', psalm: 'Псалом {0}', 회: 'Глава {0}', 막: 'Действие {0}', 연설: 'Речь {0}', 칸타르: 'Песнь {0}' },
  de: { 권: 'Buch {0}', 장: 'Kapitel {0}', 편: 'Kapitel {0}', psalm: 'Psalm {0}', 회: 'Kapitel {0}', 막: 'Akt {0}', 연설: 'Rede {0}', 칸타르: 'Cantar {0}' },
  fr: { 권: 'Livre {0}', 장: 'Chapitre {0}', 편: 'Chapitre {0}', psalm: 'Psaume {0}', 회: 'Chapitre {0}', 막: 'Acte {0}', 연설: 'Discours {0}', 칸타르: 'Cantar {0}' },
  it: { 권: 'Libro {0}', 장: 'Capitolo {0}', 편: 'Capitolo {0}', psalm: 'Salmo {0}', 회: 'Capitolo {0}', 막: 'Atto {0}', 연설: 'Orazione {0}', 칸타르: 'Cantar {0}' }
};
const PSALMS = new Set(['psalms', 'lxxpsalms', 'vgpsa']);
const BY_US = {"ko": "Unstolen이 쓴 소개입니다.", "en": "Introduction written by Unstolen.", "zh-Hans": "本介绍由 Unstolen 撰写。", "zh-Hant": "本介紹由 Unstolen 撰寫。", "es": "Introducción escrita por Unstolen.", "pt": "Introdução escrita pela Unstolen.", "ru": "Вступление написано Unstolen.", "de": "Einführung von Unstolen.", "fr": "Présentation rédigée par Unstolen.", "it": "Introduzione scritta da Unstolen."};
const SUM_US = {"ko": "Unstolen 요약", "en": "Summary by Unstolen"};
// 작품 소개·권 요약(data/seo/<언어>.json): { works: { 키: { intro: '문단\n\n문단', books: { '1': '요약' } } } }. 우리가 쓴 글이며 인용이 아니다
const seoOf = (root, ui) => { try { return JSON.parse(fs.readFileSync(path.join(root, 'data', 'seo', ui + '.json'), 'utf8')).works || {}; } catch (e) { return {}; } };
// 메타 설명 길이: 문장 끝에서 자르고, 안 되면 낱말 끝에서 자르고 '…'
const clip = (t, n = 158) => { t = String(t || '').replace(/\s+/g, ' ').trim(); if (t.length <= n) return t;
  const cut = t.slice(0, n), m = cut.match(/^[\s\S]*[.!?。！？](?=\s|$)/); if (m && m[0].length > n * 0.55) return m[0];
  const sp = cut.lastIndexOf(' '); return (sp > n * 0.6 ? cut.slice(0, sp) : cut.slice(0, n - 1)).replace(/[,;:·—–-]+$/, '') + '…'; };
const fmt = (t, ...a) => String(t).replace(/\{(\d)\}/g, (_, i) => a[+i] == null ? '' : a[+i]);

const CSS = `:root{--bg:#fafaf8;--text:#1b1d23;--sub:#5a5f6b;--accent:#2f5aa0;--line:#dcdcd5;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--bg:#121316;--text:#e9e9e6;--sub:#a0a4b0;--accent:#8fb0ee;--line:#33363f}}
*{box-sizing:border-box}
.intro{margin:14px 0 20px;max-width:42em}.intro p{margin:0 0 10px}.by{font-size:12.5px;color:var(--sub);margin:4px 0 0}.sum{margin:10px 0 18px;max-width:42em;padding:0 0 0 12px;border-left:2px solid var(--line)}.sum p{margin:0}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.75 "Pretendard Variable",Pretendard,"Noto Sans KR",system-ui,sans-serif;word-break:keep-all;-webkit-font-smoothing:antialiased}
.wrap{max-width:44rem;margin:0 auto;padding:1.25rem 1.25rem 4rem}
header{display:flex;align-items:center;gap:1rem;padding-bottom:.9rem;border-bottom:1px solid var(--line);font-size:.875rem}
header .brand{font:500 1.3rem/1 "EB Garamond",Georgia,"Times New Roman",serif;color:var(--text);text-decoration:none;margin-right:auto}
header a{color:var(--sub);text-decoration:none}
.crumb{font-size:.8125rem;color:var(--sub);margin:1.5rem 0 0}
.crumb a{color:var(--sub)}
h1{font:700 1.9rem/1.25 "Pretendard Variable",Pretendard,system-ui,sans-serif;margin:.5rem 0 .4rem}
.sub{color:var(--sub);font-size:.9rem;margin:0 0 1.25rem}
.open{display:inline-block;padding:.55rem 1.1rem;border-radius:999px;background:var(--text);color:var(--bg);text-decoration:none;font-size:.9rem;margin:0 0 1.5rem}
.ln{padding:.9rem 0;border-top:1px solid var(--line)}
.ref{font-size:.75rem;color:var(--sub);font-variant-numeric:tabular-nums}
.tx{font:1.25rem/1.85 "Gentium Plus","GFS Didot","Noto Serif","Palatino Linotype","Times New Roman",serif;margin:.15rem 0}
.tx:lang(he){font-family:"SBL Hebrew","Ezra SIL","Noto Serif Hebrew","Times New Roman",serif;font-size:1.45rem;text-align:right}
.tx:lang(zh-Hant),.tx:lang(ko-Hani){font-family:"Noto Serif CJK TC","Noto Serif TC","Songti TC","MingLiU",serif;letter-spacing:.04em}
.wd b,.wd i{font-family:"Gentium Plus","Noto Serif","Palatino Linotype","Times New Roman",serif}
.wd i{font-style:normal}
.tr{font-size:.95rem;color:var(--text);opacity:.86}
.wd{font-size:.82rem;color:var(--sub);margin:.3rem 0 0;line-height:1.6}
.wd b{font-weight:600;color:var(--text)}
.pager{display:flex;justify-content:space-between;gap:1rem;margin:2rem 0 0;font-size:.9rem}
.pager a{color:var(--accent);text-decoration:none}
.grid{display:flex;flex-wrap:wrap;gap:.4rem;margin:.5rem 0 1.5rem;padding:0;list-style:none}
.grid a{display:block;min-width:2.75rem;padding:.4rem .6rem;text-align:center;border:1px solid var(--line);border-radius:6px;color:var(--text);text-decoration:none;font-variant-numeric:tabular-nums}
.grid a:hover{border-color:var(--sub)}
.works{list-style:none;padding:0;margin:.25rem 0 1.75rem;columns:2 15rem;column-gap:2rem}
.works li{break-inside:avoid;padding:.2rem 0}
.works a{color:var(--text);text-decoration:none}
.works a:hover{text-decoration:underline}
.works small{color:var(--sub)}
h2{font-size:.85rem;font-weight:600;color:var(--sub);margin:2.25rem 0 .25rem}
a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
footer{margin-top:3rem;padding-top:1rem;border-top:1px solid var(--line);font-size:.8rem;color:var(--sub)}
footer a{color:var(--sub)}
.alt{margin-top:.6rem;display:flex;flex-wrap:wrap;gap:.2rem .8rem}
.lead{font-size:1.05rem;max-width:40em;margin:.25rem 0 1rem}
.pts{margin:0 0 1.5rem;padding-left:1.1rem;max-width:40em;color:var(--sub);font-size:.92rem}.pts li{margin:.15rem 0}
.tag{font-size:.72rem;color:var(--sub);border:1px solid var(--line);border-radius:4px;padding:0 .3rem;margin-left:.35rem;white-space:nowrap}
.bk{display:block;font-size:.8rem;margin:.1rem 0 .2rem}.bk a{color:var(--accent);margin-right:.5rem;text-decoration:none}
.note{font-size:.85rem;color:var(--sub);max-width:40em;margin:1.5rem 0 0}
.aud{display:flex;flex-wrap:wrap;gap:.4rem;margin:.4rem 0 1.25rem;padding:0;list-style:none}.aud a{display:block;padding:.3rem .75rem;border:1px solid var(--line);border-radius:999px;color:var(--text);text-decoration:none;font-size:.85rem}.aud a:hover{border-color:var(--sub)}`;

function loadFile(file, cache) {
  if (cache.has(file)) return cache.get(file);
  const win = { __RAW_CHAPTER_DATA: {} };
  try { new Function('window', fs.readFileSync(file, 'utf8'))(win); } catch (e) { console.warn('읽기 실패:', file, e.message); }
  cache.set(file, win.__RAW_CHAPTER_DATA);
  return win.__RAW_CHAPTER_DATA;
}
const lineNo = ref => +((/(\d+)\s*$/.exec(ref || '') || [])[1] || 0);
// 앱의 loadChapterScript 와 같은 순서: 장 파일 → (없거나 '변경분'만 있으면) 책 묶음
// 행 번역 사전: data/trans/<언어>/<파일 이름> → { 행번호: 번역 }
function trOf(root, ui, file) {
  const f = path.join(root, 'data', 'trans', ui, path.basename(file || ''));
  if (!file || !fs.existsSync(f)) return null;
  const w = { __SJ_TR: {} }; new Function('window', fs.readFileSync(f, 'utf8'))(w);
  const v = Object.values(w.__SJ_TR)[0]; return v && typeof v === 'object' ? v : null;
}

function rowsOf(root, c, cache) {
  const f = path.join(root, c.file);
  let rows = fs.existsSync(f) ? loadFile(f, cache) : null, delta = false;
  if (rows) { delta = !!rows['delta:' + c.id]; rows = rows[c.id]; }
  if ((!rows || delta) && c.bundle && fs.existsSync(path.join(root, c.bundle))) {
    const base = loadFile(path.join(root, c.bundle), cache)[c.id];
    if (base && delta && Array.isArray(rows)) { const m = new Map(base.map(r => [r.ref, r])); rows.forEach(r => m.set(r.ref, r)); rows = [...m.values()].sort((a, b) => lineNo(a.ref) - lineNo(b.ref)); }
    else if (!rows) rows = base;
  }
  return Array.isArray(rows) ? rows.filter(r => r && Array.isArray(r.words) && r.words.length) : [];
}

// rel = 'library' | '<key>' | '<key>/<n>' (언어 앞부분 없이). alts = [{ L, rel }] 같은 내용의 언어판들
const relOf = (L, rel) => (L.dir ? L.dir + '/' : '') + (rel ? rel + '/' : '');   // rel 이 빈 글자면 그 언어의 첫 화면(/, /en/)
// 장 페이지는 JS가 되면 같은 주소에서 앱(shell.html)으로 바뀐다: 로딩 표시 → shell.html 을 받아 <base> 를 넣고 document.write.
// 다른 주소로 보내지 않으므로(리디렉션 아님) 구글이 그린 화면도 이 주소의 것이고, 정적 페이지의 제목·설명·canonical·hreflang 을 앱 머리에 옮겨 둔다.
// 뿌리(/)는 광고·주소 검색으로 누구나 들어오는 곳이라 한 언어로 고정하지 않는다(S.auto, 2026-12-25): 앱 언어와 탭 제목은 방문자 언어를 따르고,
// 검색·링크 미리보기 로봇이 읽는 정적 문구는 영어(국제 기본, x-default). 한국어 첫 화면은 /ko/.
// S.auto 일 때 keep 은 { 언어: 머리 글 }, common 은 언어와 무관한 canonical·hreflang
// 받기에 실패하거나 12초가 넘으면 정적 페이지를 그대로 보여 준다. ?static 을 붙이면 정적 페이지만 본다
// 기다리는 화면은 shell.html 의 것(종이 바탕·로고·청금석 줄)을 그대로 쓴다 — 정적 페이지에서 앱으로 바뀔 때 화면이 이어진다. main() 이 shell.html 에서 읽어 넣는다
let BOOT_CSS = '';
const bootHead = (S, up, keep, common = '') => `<style>${BOOT_CSS}</style>
<script>(function(){var d=document.documentElement;if(!window.fetch||!history.replaceState||/[?&]static\\b/.test(location.search))return;d.classList.add('sj-boot');try{d.setAttribute('data-theme',localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))}catch(e){}
var S=${JSON.stringify(S)},K=${JSON.stringify(keep).replace(/</g, '\\u003c')},C=${JSON.stringify(common).replace(/</g, '\\u003c')},B=${JSON.stringify(up)};function fail(){d.classList.remove('sj-boot');d.classList.add('sj-booted')}var t=setTimeout(fail,12000);
if(S.auto){K=(K[visitor()]||K.en)+C;S=null}
function pick(v){v=String(v||'').toLowerCase();if(!v)return'';if(/^zh/.test(v))return/hant|tw|hk|mo/.test(v)?'zh-hant':'zh-hans';var b=v.split('-')[0];return['ko','en','es','pt','ru','de','fr','it'].indexOf(b)>=0?b:''}
function visitor(){var q=(location.search.match(/[?&]lang=([\\w-]+)/)||[])[1],x=pick(q),n=navigator.languages||[navigator.language],i;if(!x)try{x=pick(localStorage.getItem('uiLang'))}catch(e){}for(i=0;i<n.length&&!x;i++)x=pick(n[i]);return x||'en'}
fetch(B+'shell.html',{cache:'no-cache'}).then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(h){if(!d.classList.contains('sj-boot'))return;clearTimeout(t);
h=h.replace(/<title>[\\s\\S]*?<\\/title>/,'').replace(/<meta name="description"[^>]*>/,'').replace(/<link rel="canonical"[^>]*>/,'').replace('<head>',function(){return '<head><base href="'+B+'">'+(S?'<script>window.__SJ_STATIC='+JSON.stringify(S)+'<\\/script>':'')+K});
history.replaceState(null,'',location.pathname+location.search+(S&&S.work?'#/'+S.work+'/'+S.book:location.hash));document.open();document.write(h);document.close()}).catch(fail)})()</script>
`;
// atRoot: 내용은 L 언어지만 주소는 뿌리(/). xdef: x-default 가 가리킬 주소(없으면 영어판)
const headOf = (title, desc) => `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">`;
const page = ({ L, rel, title, desc, site, alts, ld, body, boot, atRoot, xdef }) => {
  const depth = atRoot ? 0 : relOf(L, rel).split('/').length - 1, up = '../'.repeat(depth), s = S[L.ui];
  const abs = r => site ? site + '/' + r : '';
  const canonical = abs(atRoot ? '' : relOf(L, rel));
  const enAlt = alts.find(a => a.L.ui === 'en');
  const hreflang = site ? alts.map(a => `<link rel="alternate" hreflang="${a.L.hl}" href="${esc(abs(relOf(a.L, a.rel)))}">`).join('\n')
    + (enAlt ? `\n<link rel="alternate" hreflang="x-default" href="${esc(abs(xdef != null ? xdef : relOf(enAlt.L, enAlt.rel)))}">` : '') + '\n' : '';
  const others = atRoot ? alts : alts.filter(a => a.L !== L);
  const app = atRoot ? 'shell.html' : `${up}shell.html?lang=${L.ui}`, pol = up + (L.dir ? L.dir + "/" : "");   // 정책 페이지도 언어판(build_public.mjs 가 만든다)
  const links = (canonical ? `<link rel="canonical" href="${esc(canonical)}">` : '') + hreflang;
  const bootOf = () => boot.auto
    ? bootHead(boot, up, Object.fromEntries(Object.entries(HOME).map(([ui, h]) => [ui.toLowerCase(), headOf(h.title, h.desc)])), links)
    : bootHead(boot, up, headOf(title, desc) + links);
  return `<!DOCTYPE html>
<html lang="${L.hl}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n<meta property="og:url" content="${esc(canonical)}">\n` : ''}${hreflang}<meta property="og:type" content="article"><meta property="og:site_name" content="Unstolen"><meta property="og:locale" content="${L.hl.replace('-', '_')}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">${site ? `<meta property="og:image" content="${esc(site)}/img/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : ''}<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${up}img/favicon.svg" type="image/svg+xml"><link rel="icon" href="${up}img/favicon-32.png" sizes="32x32" type="image/png"><link rel="apple-touch-icon" href="${up}img/apple-touch-icon.png"><link rel="manifest" href="${up}manifest.json">
<style>${CSS}</style>
${boot ? bootOf() : ''}${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n` : ''}</head>
<body><div class="wrap">
<header><a class="brand" href="${app}" lang="en">Unstolen</a><a href="${up}${L.dir ? L.dir + '/' : ''}library/">${esc(s.lib)}</a><a href="${pol}about">About</a></header>
<main>
${body}
</main>
<footer>${esc(s.foot).replace(/([.。])\s*(?=[^\s.。])/g, '$1<br>').replace('{0}', `<a href="${pol}about">About &amp; License</a>`)} · <a href="${pol}privacy">Privacy</a> · <a href="${pol}contact">Contact</a>
${others.length ? `<div class="alt notranslate" translate="no"><span translate="yes">${esc(s.langs)}:</span>${others.map(a => `<a href="${up}${relOf(a.L, a.rel)}" hreflang="${a.L.hl}" lang="${a.L.hl}">${esc(NATIVE[a.L.ui])}</a>`).join('')}</div>` : ''}</footer>
</div></body></html>
`;
};

export function buildSeoPages({ root, out, site }) {
  const cat = JSON.parse(fs.readFileSync(path.join(root, 'data', 'catalog.json'), 'utf8'));
  const audKeys = a => a.groups.flatMap(g => g.items ? g.items.map(i => i[0]) : g.prefix ? Object.keys(cat.works).filter(k => k.startsWith(g.prefix)) : g.keys);
  { const sh = fs.readFileSync(path.join(root, 'shell.html'), 'utf8'), a = sh.indexOf('html.sj-boot body>*{'), b = sh.indexOf('</style>', a);
    BOOT_CSS = a > 0 && b > a ? sh.slice(a, b).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, '') : 'html.sj-boot body>*{visibility:hidden}'; }
  const SEO = {}; for (const L of LANGS) SEO[L.ui] = seoOf(root, L.ui);
  const D = {}; for (const L of LANGS) if (L.ui !== 'ko') D[L.ui] = JSON.parse(fs.readFileSync(path.join(root, 'i18n', L.ui + '.json'), 'utf8'));
  if (cat.works.ko) throw new Error("작품 키 'ko' 가 한국어 첫 화면 주소와 겹칩니다");
  for (const L of LANGS) if (L.dir && cat.works[L.dir]) throw new Error(`작품 키 '${L.dir}' 가 언어 주소와 겹칩니다`);
  const tr = (L, ko) => L.ui === 'ko' || ko == null || ko === '' ? ko : (D[L.ui][ko] != null ? D[L.ui][ko] : null);
  const urls = [], cache = new Map(), done = {}, perLang = {}, mixed = [];
  let thin = 0, pages = 0, bytes = 0;
  const byWork = {}, info = {};
  cat.chapters.forEach(c => (byWork[c.key] = byWork[c.key] || []).push(c));
  const write = (L, rel, html) => {
    // 한국어가 아닌 페이지: 원문(lang 이 달린 칸)과 '한국어' 언어 링크를 빼고 한글이 남으면 기록
    if (L.ui !== 'ko' && HANGUL.test(html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<p class="tx"[^>]*>[\s\S]*?<\/p>|<small lang="[^"]*">[^<]*<\/small>|<a [^>]*lang="ko"[^>]*>[^<]*<\/a>/g, ''))) mixed.push(relOf(L, rel));
    const p = path.join(out, relOf(L, rel), 'index.html'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, html);
    pages++; bytes += Buffer.byteLength(html); perLang[L.ui] = (perLang[L.ui] || 0) + 1; urls.push(relOf(L, rel));
  };
  const unitName = (L, w, key, n) => L.ui === 'ko' ? `${n}${w.unit || '권'}` : fmt(UNITS[L.ui][PSALMS.has(key) && w.unit === '편' ? 'psalm' : (w.unit || '권')] || UNITS[L.ui]['권'], n);
  const workName = (L, w) => tr(L, w.title) || w.orig || w.name || w.title;
  // 한국어가 아닌 페이지에 넣어도 되는 글자만(번역이 없으면 버린다)
  const safe = (L, v) => { const t = tr(L, v); return t && !(L.ui !== 'ko' && HANGUL.test(t)) ? t : ''; };
  const subLine = (L, w) => [safe(L, w.langName), w.orig, safe(L, w.author || w.cat), safe(L, w.note)].filter(Boolean).join(' · ');

  const ONLY = process.env.SEO_ONLY ? new Set(process.env.SEO_ONLY.split(',')) : null;   // 점검용: SEO_ONLY=iliad,psalms 처럼 일부 작품만 만든다(배포 빌드에서는 쓰지 않음)
  for (const [key, chs] of Object.entries(byWork)) {
    const w = cat.works[key]; if (!w) continue;
    if (ONLY && !ONLY.has(key)) continue;
    const have = [];
    for (const c of chs) { const rows = rowsOf(root, c, cache); if (rows.length) have.push({ c, rows }); }
    cache.clear();   // 작품이 바뀌면 묶음을 비운다(메모리)
    if (!have.length) continue;
    done[key] = true;
    info[key] = { books: new Set(have.map(h => h.c.book)),
      aKo: have.some(h => h.rows.some(r => r.words.some(x => x.gloss_kr || x.meaning))),
      aEn: have.some(h => h.rows.some(r => r.words.some(x => x.gloss_en && !HANGUL.test(x.gloss_en)))),
      tr: Object.fromEntries(LANGS.map(L => [L.ui, L.ui === 'ko' ? have.some(h => h.rows.some(r => r.trans)) : have.some(h => h.c.file && fs.existsSync(path.join(root, 'data', 'trans', L.ui, path.basename(h.c.file))))])) };
    const dir = RTL.has(w.lang) ? 'rtl' : 'ltr';
    const workAlts = LANGS.map(L => ({ L, rel: key }));

    // 권·장 페이지: 한국어·영어
    have.forEach(({ c, rows }, i) => {
      const n = c.book, prev = have[i - 1], next = have[i + 1];
      const chAlts = LANGS.filter(L => FULL.has(L.ui)).map(L => ({ L, rel: `${key}/${n}` }));
      for (const L of LANGS.filter(L => FULL.has(L.ui))) {
        const ko = L.ui === 'ko', s = S[L.ui], wn = workName(L, w), label = ko ? `${w.title} ${n}${w.unit || '권'}` : (L.ui === 'en' && PSALMS.has(key) && w.unit === '편' && /Psalms$/.test(wn)) ? `${wn.slice(0, -1)} ${n}` : `${wn} ${unitName(L, w, key, n)}`;
        const lem = x => { const t = String(x.lemma || '').normalize('NFC'); if (ko) return t; const c = t.replace(/\s*[(（][^()（）]*[가-힣][^()（）]*[)）]/g, '').trim(); return HANGUL.test(c) ? '' : c; };
        const gloss = x => ko ? (x.gloss_kr || x.meaning) : (x.gloss_en && !HANGUL.test(x.gloss_en) ? x.gloss_en : '');
        const analyzed = rows.some(r => r.words.some(x => gloss(x)));
        // 영어 행 번역(data/trans/en/<파일>.js)이 있으면 영어판에 같이 싣는다
        const trMap = ko ? null : trOf(root, L.ui, c.file);
        const trTxt = r => ko ? r.trans : (trMap && trMap[String(lineNo(r.ref))]) || '';
        const firstTr = ko ? (rows.find(r => r.trans) || {}).trans || '' : (trMap ? trTxt(rows.find(r => trTxt(r)) || rows[0]) : '');
        if (ko && !firstTr && !analyzed) thin++;
        const langName = ko ? w.langName : safe(L, w.langName);
        const kind = kindOf(key, w);
        const title = ko ? `${label} 원문${firstTr ? '·번역' : ''}${analyzed ? '·단어 분석' : ''} | Unstolen` : titleOf(L.ui, { head: label, kind, name: langName, tr: !!firstTr, parse: analyzed });
        const sum = ((SEO[L.ui][key] || {}).books || {})[String(n)] || '';
        const desc0 = ko ? descOf('ko', { head: label, kind, name: w.langName, tr: !!firstTr, parse: analyzed, extra: firstTr ? firstTr.replace(/\s+/g, ' ').slice(0, 90) + '… ' + APP.ko : APP.ko }) : descOf(L.ui, { head: label, kind, name: langName, tr: !!firstTr, parse: analyzed, extra: firstTr ? `“${firstTr.replace(/[,;:.\s]+$/, '')}” Read it line by line in the free study app.` : 'Read it line by line, then open the free study app for word notes, grammar and your own translation.' });
        const desc = sum ? (ko ? clip(sum.length < 125 ? sum + ' ' + `${w.langName} 원문${firstTr ? '과 번역' : ''}${analyzed ? ', 단어별 문법 분석' : ''}으로 읽기.` : sum) : descOf(L.ui, { head: label, kind, name: langName, tr: !!firstTr, parse: analyzed, extra: sum })) : desc0;
        const lines = rows.map(r => {
          const ref = r.sec != null ? `${ko ? w.title : wn} ${n}.${r.sec}` : (ko || !HANGUL.test(r.ref || '') ? r.ref : `${wn} ${n}.${lineNo(r.ref)}`);
          const wd = r.words.filter(x => x.lemma && gloss(x));
          return `<div class="ln" id="l${lineNo(r.ref)}"><div class="ref">${esc(ref)}</div><p class="tx" lang="${esc(w.lang)}" dir="${dir}">${esc(joinWords(r.words))}</p>`
            + (trTxt(r) ? `<p class="tr">${esc(trTxt(r))}</p>` : '')
            + (wd.length ? `<p class="wd">${wd.map(x => `<b lang="${esc(w.lang)}">${esc(String(x.g).normalize('NFC'))}</b> ${lem(x) ? `<i lang="${esc(w.lang)}">${esc(lem(x))}</i> ` : ''}— ${esc(gloss(x))}`).join(' · ')}</p>` : '')
            + '</div>';
        }).join('\n');
        const up = L.dir ? '../../../' : '../../';
        const ld = { '@context': 'https://schema.org', '@graph': [
          { '@type': 'Chapter', name: label, position: n, ...(sum ? { description: sum } : {}), inLanguage: [w.lang, L.hl], isPartOf: { '@type': 'Book', name: wn, ...(w.orig ? { alternateName: w.orig } : {}), inLanguage: w.lang, url: site ? site + '/' + relOf(L, key) : undefined }, url: site ? site + '/' + relOf(L, `${key}/${n}`) : undefined, publisher: { '@type': 'Organization', name: 'Unstolen' } },
          { '@type': 'BreadcrumbList', itemListElement: [
            { '@type': 'ListItem', position: 1, name: s.lib, item: site ? site + '/' + relOf(L, 'library') : undefined },
            { '@type': 'ListItem', position: 2, name: wn, item: site ? site + '/' + relOf(L, key) : undefined },
            { '@type': 'ListItem', position: 3, name: ko ? `${n}${w.unit || '권'}` : unitName(L, w, key, n) }] }] };
        write(L, `${key}/${n}`, page({ L, rel: `${key}/${n}`, title, desc, site, alts: chAlts, ld, boot: { lang: L.ui, work: key, book: n }, body:
          `<p class="crumb"><a href="../../library/">${esc(s.lib)}</a> › <a href="../">${esc(wn)}</a></p>
<h1>${esc(label)}</h1>
<p class="sub">${esc(ko ? [w.langName, w.orig, w.author || w.cat, w.note].filter(Boolean).join(' · ') : subLine(L, w))}</p>
${sum ? `<div class="sum"><p>${esc(sum)}</p><p class="by">${esc(SUM_US[L.ui] || '')}</p></div>\n` : ''}<a class="open" href="${up}shell.html?lang=${L.ui}#/${esc(key)}/${n}">${esc(ko ? (analyzed ? s.openA : s.open) : s.open)}</a>
${lines}
<nav class="pager">${prev ? `<a href="../${prev.c.book}/">← ${esc(ko ? prev.c.book + (w.unit || '권') : unitName(L, w, key, prev.c.book))}</a>` : '<span></span>'}${next ? `<a href="../${next.c.book}/">${esc(ko ? next.c.book + (w.unit || '권') : unitName(L, w, key, next.c.book))} →</a>` : '<span></span>'}</nav>` }));
      }
    });

    // 작품 페이지: 10개 언어. 권·장 페이지가 없는 언어는 번호가 앱으로 바로 간다
    for (const L of LANGS) {
      const ko = L.ui === 'ko', s = S[L.ui], wn = workName(L, w), full = FULL.has(L.ui);
      const langName = ko ? w.langName : safe(L, w.langName);
      const up = L.dir ? '../../' : '../';
      const sx = SEO[L.ui][key] || {}, intro = sx.intro || '', auth = sx.author || (ko ? w.author : safe(L, w.author));
      const href = n => full ? `${n}/` : `${up}shell.html?lang=${L.ui}#/${key}/${n}`;
      write(L, key, page({ L, rel: key, site, alts: workAlts, boot: { lang: L.ui, work: key, book: have[0].c.book },
        title: titleOf(L.ui, { head: wn + (w.orig && w.orig !== wn && wlen(`${wn} (${w.orig})`) <= 44 ? ` (${w.orig})` : ''), kind: kindOf(key, w), name: langName, tr: info[key].tr[L.ui], parse: info[key].aKo || info[key].aEn }),
        desc: descOf(L.ui, { head: wn, kind: kindOf(key, w), name: langName, tr: info[key].tr[L.ui], parse: info[key].aKo || info[key].aEn, author: auth, extra: intro ? intro.split(/\n\n+/)[0] : fmt(SECT[L.ui], have.length) + ' ' + APP[L.ui] }),
        ld: { '@context': 'https://schema.org', '@type': 'Book', name: wn, ...(w.orig ? { alternateName: w.orig } : {}), ...(auth ? { author: { '@type': 'Person', name: auth } } : {}), ...(intro ? { description: clip(intro, 300) } : {}), inLanguage: w.lang, isAccessibleForFree: true, publisher: { '@type': 'Organization', name: 'Unstolen' }, url: site ? site + '/' + relOf(L, key) : undefined },
        body: `<p class="crumb"><a href="../library/">${esc(s.lib)}</a></p>
<h1>${esc(wn)}</h1>
<p class="sub">${esc(ko ? [w.langName, w.orig, w.author || w.cat, w.note].filter(Boolean).join(' · ') : subLine(L, w))}</p>
${intro ? `<section class="intro">${intro.split(/\n\n+/).map(p => `<p>${esc(p)}</p>`).join('')}<p class="by">${esc(BY_US[L.ui])}</p></section>\n` : ''}${(() => { const a = AUDIENCES.filter(x => audKeys(x).includes(key)); return a.length ? `<ul class="aud">${a.map(x => `<li><a href="${up}${L.dir ? L.dir + '/' : ''}learn/${x.slug}/">${esc(AT[L.ui][x.slug].name)}</a></li>`).join('')}</ul>\n` : ''; })()}${s.tapApp ? `<p class="sub">${esc(s.tapApp)}</p>\n` : ''}<a class="open" href="${up}shell.html?lang=${L.ui}#/${esc(key)}/${have[0].c.book}">${esc(s.open)}</a>
<ul class="grid">${have.map(h => `<li><a href="${href(h.c.book)}" aria-label="${esc(ko ? w.title + ' ' + h.c.book + (w.unit || '권') : wn + ' ' + unitName(L, w, key, h.c.book))}">${h.c.book}</a></li>`).join('')}</ul>` }));
    }
  }

  // 독자층별 소개 페이지 /learn/<slug>/ : 10개 언어 (scripts/seo_audiences.mjs)
  for (const A of AUDIENCES) {
    const alts = LANGS.map(L => ({ L, rel: `learn/${A.slug}` }));
    for (const L of LANGS) {
      const t = AT[L.ui], x = t[A.slug], ko = L.ui === 'ko', full = FULL.has(L.ui);
      const up = L.dir ? '../../../' : '../../', dp = L.dir ? L.dir + '/' : '';
      const tags = k => { const i = info[k]; return i ? [(ko ? i.aKo : i.aEn) ? t.tagA : '', i.tr[L.ui] ? t.tagT : ''].filter(Boolean).map(v => `<span class="tag">${esc(v)}</span>`).join('') : ''; };
      const bookHref = (k, n) => full ? `${up}${dp}${k}/${n}/` : `${up}shell.html?lang=${L.ui}#/${k}/${n}`;
      const listed = [];
      const groups = A.groups.map(g => {
        const rows = (g.items || audKeys({ groups: [g] }).map(k => [k, null])).filter(([k]) => done[k] && cat.works[k]).map(([k, bks]) => {
          const w = cat.works[k]; listed.push(k);
          const nb = (bks || []).filter(n => info[k].books.has(n));
          return `<li><a href="${up}${dp}${k}/">${esc(workName(L, w))}</a>${w.orig ? ` <small lang="${esc(w.lang)}">${esc(w.orig)}</small>` : ''}${tags(k)}`
            + (nb.length && info[k].books.size > 1 ? `<span class="bk">${esc(t.books)}: ${nb.map(n => `<a href="${bookHref(k, n)}">${esc(ko ? n + (w.unit || '권') : unitName(L, w, k, n))}</a>`).join('')}</span>` : '') + '</li>';
        });
        return rows.length ? `<h2>${esc(x.g[g.id])}</h2><ul class="works${g.items ? ' one' : ''}">${rows.join('')}</ul>` : '';
      }).join('\n');
      const others = AUDIENCES.filter(o => o !== A);
      const ld = { '@context': 'https://schema.org', '@graph': [
        { '@type': 'CollectionPage', name: x.h, description: x.d, inLanguage: L.hl, url: site ? site + '/' + relOf(L, `learn/${A.slug}`) : undefined, isAccessibleForFree: true,
          audience: { '@type': A.slug === 'exams' ? 'EducationalAudience' : 'Audience', audienceType: x.name, ...(A.slug === 'exams' ? { educationalRole: 'student' } : {}) },
          isPartOf: { '@type': 'WebSite', name: 'Unstolen', url: site || undefined },
          mainEntity: { '@type': 'ItemList', numberOfItems: [...new Set(listed)].length, itemListElement: [...new Set(listed)].map((k, i) => ({ '@type': 'ListItem', position: i + 1, name: workName(L, cat.works[k]), url: site ? site + '/' + relOf(L, k) : undefined })) } },
        { '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: S[L.ui].lib, item: site ? site + '/' + relOf(L, 'library') : undefined },
          { '@type': 'ListItem', position: 2, name: x.name }] }] };
      write(L, `learn/${A.slug}`, page({ L, rel: `learn/${A.slug}`, site, alts, boot: { lang: L.ui, hub: true }, title: x.t, desc: clip(x.d, 160), ld,
        body: `<p class="crumb"><a href="${up}${dp}library/">${esc(S[L.ui].lib)}</a> › ${esc(t.nav)}</p>
<h1>${esc(x.h)}</h1>
<p class="lead">${esc(x.lead)}</p>
<ul class="pts">${x.pts.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
<a class="open" href="${up}shell.html?lang=${L.ui}">${esc(S[L.ui].open)}</a>
${groups}
${x.note ? `<p class="note">${esc(x.note)}</p>\n` : ''}<h2>${esc(t.nav)}</h2><ul class="aud">${others.map(o => `<li><a href="../${o.slug}/">${esc(t[o.slug].name)}</a></li>`).join('')}</ul>` }));
    }
  }

  // 전체 작품 목록: 10개 언어
  const libAlts = LANGS.map(L => ({ L, rel: 'library' }));
  for (const L of LANGS) {
    const s = S[L.ui];
    const groups = LANG_ORDER.map(([lang, name]) => [lang === 'ko-Hani' ? s.hanKr : (tr(L, name) || name), Object.entries(cat.works).filter(([k, w]) => w.lang === lang && done[k])]).filter(g => g[1].length);
    write(L, 'library', page({ L, rel: 'library', site, alts: libAlts, boot: { lang: L.ui, hub: true }, title: s.libTitle, desc: s.libDesc,
      body: `<h1>${esc(s.lib)}</h1>\n<p class="sub">${esc(fmt(s.count, Object.keys(done).length))}</p>\n<ul class="aud" aria-label="${esc(AT[L.ui].nav)}">${AUDIENCES.map(a => `<li><a href="../learn/${a.slug}/">${esc(AT[L.ui][a.slug].name)}</a></li>`).join('')}</ul>\n`
        + groups.map(([name, ws]) => `<h2>${esc(name)}</h2><ul class="works">${ws.map(([k, w]) => `<li><a href="../${k}/">${esc(workName(L, w))}</a>${w.orig ? ` <small lang="${esc(w.lang)}">${esc(w.orig)}</small>` : ''}</li>`).join('')}</ul>`).join('\n') }));
  }
  // 언어별 첫 화면(/, /en/, /it/ …): 그 언어의 제목·설명·로그인 혜택 문구, 눌러서 들어오면 같은 주소에서 앱(서재)으로 바뀐다
  // 뿌리(/)는 영어 문구(검색·링크 미리보기용, x-default) + 방문자 언어로 여는 앱. 한국어 첫 화면은 /ko/
  const homeAlts = LANGS.map(L => ({ L, rel: L.ui === 'ko' ? 'ko' : '' }));
  const home = (L, atRoot) => {
    const s = S[L.ui], h = HOME[L.ui], rel = L.ui === 'ko' ? 'ko' : '';
    const pre = atRoot ? L.dir + '/' : L.ui === 'ko' ? '../' : '';   // 본문 링크(작품·목록) 앞부분: 그 언어 폴더로
    const app = atRoot ? 'shell.html' : `${L.ui === 'ko' || L.dir ? '../' : ''}shell.html?lang=${L.ui}`;
    const groups = LANG_ORDER.map(([lang, name]) => [lang === 'ko-Hani' ? s.hanKr : (tr(L, name) || name), Object.entries(cat.works).filter(([k, w]) => w.lang === lang && done[k])]).filter(g => g[1].length);
    return page({ L, rel, site, alts: homeAlts, atRoot, xdef: '', boot: atRoot ? { hub: true, auto: true } : { lang: L.ui, hub: true }, title: h.title, desc: h.desc,
      ld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Unstolen', url: site ? site + '/' + (atRoot ? '' : relOf(L, rel)) : undefined, inLanguage: L.hl, description: h.desc },
      body: `<h1>${esc(h.h)}</h1>\n<p class="lead">${esc(h.lead)}</p>\n<a class="open" href="${app}">${esc(s.open)}</a>\n<ul class="pts">${h.pts.map(p => `<li>${esc(p)}</li>`).join('')}</ul>\n<h2>${esc(h.loginH)}</h2>\n<p>${esc(h.loginP)}</p>\n<h2>${esc(s.lib)}</h2>\n<ul class="aud" aria-label="${esc(AT[L.ui].nav)}">${AUDIENCES.map(a => `<li><a href="${pre}learn/${a.slug}/">${esc(AT[L.ui][a.slug].name)}</a></li>`).join('')}</ul>\n`
        + groups.map(([name, ws]) => `<h2>${esc(name)}</h2><ul class="works">${ws.map(([k, w]) => `<li><a href="${pre}${k}/">${esc(workName(L, w))}</a>${w.orig ? ` <small lang="${esc(w.lang)}">${esc(w.orig)}</small>` : ''}</li>`).join('')}</ul>`).join('\n') });
  };
  for (const L of LANGS) write(L, L.ui === 'ko' ? 'ko' : '', home(L, false));
  const EN = LANGS.find(L => L.ui === 'en');
  write({ ...EN, dir: '' }, '', home(EN, true));
  // 목록 페이지가 사이트맵 앞쪽에

  urls.sort((a, b) => (b.endsWith('library/') - a.endsWith('library/')));
  return { urls, pages, bytes, thin, perLang, mixed };
}
