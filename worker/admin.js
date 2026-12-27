// 운영자 전용 사용자 목록 GET /admin (2026-12-28). D1 콘솔의 긴 키 대신 계정 하나를 한 줄로 본다.
// - 권한 확인은 worker/index.js 가 한다(isAdmin: 개발자 계정 dev=1, ADMIN_USER_ID 를 두면 그 계정만). 여기는 읽어서 그리기만 한다.
// - 번호는 가입 순서를 그때그때 센 표시용이다. 저장하지 않고 주소·API 에서 계정을 찾는 데 쓰지 않는다(계정이 지워지면 뒤 번호가 당겨진다).
// - 보여 주는 것은 날짜·요금·로그인 방식·저장 개수뿐. 학습 자료의 내용, 닉네임(처리방침: 본인에게만 보임), 로그인 식별값, 세션, 결제 번호는 읽지 않는다.
// - 서버에서 HTML 로 그려 보낸다(스크립트 없음). 읽기만 한다.

const TZ = 'Australia/Sydney';
const DAY = 86400000;
const MAX_ROWS = 1000;   // 화면에 그리는 계정 수(새 가입부터). 번호는 전체 기준

const USERS_SQL = `
  SELECT u.id, u.created_at, u.trial_ends_at, u.last_active_at, u.dev, s.status, s.period_end, s.cancel_at,
         (SELECT group_concat(provider, ', ') FROM identities i WHERE i.user_id = u.id) AS provider,
         ROW_NUMBER() OVER (ORDER BY u.created_at, u.id) AS no
  FROM users u LEFT JOIN subscriptions s ON s.user_id = u.id
  ORDER BY no DESC`;

// 행 키의 앞부분으로만 센다(값은 읽지 않음). 예전 단어장 행(권 하나 = 배열, 키 조각 3개)만 배열 길이를 센다
const COUNTS_SQL = `
  SELECT user_id,
    SUM(CASE WHEN k LIKE 'vocabData' || char(31) || '%' THEN
          CASE WHEN length(k) - length(replace(k, char(31), '')) = 2 AND json_valid(v) THEN json_array_length(v) ELSE 1 END
        ELSE 0 END) AS words,
    SUM(CASE WHEN k LIKE 'memo::%' OR k LIKE 'memoc::%' OR k LIKE 'memof::%' THEN 1 ELSE 0 END) AS memos,
    SUM(CASE WHEN k LIKE 'mytrans::%' THEN 1 ELSE 0 END) AS trans,
    SUM(CASE WHEN k LIKE 'bookmarks' || char(31) || '%' THEN 1 ELSE 0 END) AS marks
  FROM user_kv WHERE deleted = 0 GROUP BY user_id`;

export async function loadUsers(env) {
  const [u, c] = await env.DB.batch([env.DB.prepare(USERS_SQL), env.DB.prepare(COUNTS_SQL)]);
  const counts = new Map((c.results || []).map(r => [r.user_id, r]));
  return (u.results || []).map(r => ({ ...r, ...(counts.get(r.id) || { words: 0, memos: 0, trans: 0, marks: 0 }) }));
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const day = t => t ? dayFmt.format(t) : '-';
const shortDay = t => day(t).slice(5).replace('-', '.');
const dayCell = t => t ? `<span class="c">${day(t).slice(0, 2)}</span>${day(t).slice(2)}` : '-';

// 요금 칸: [글, 강조 여부]
function planOf(r, now, isPro) {
  if (r.dev) return ['개발자', false];
  const sub = r.status ? { status: r.status, periodEnd: r.period_end, cancelAt: r.cancel_at } : null;
  if (isPro({ dev: false, sub }, now)) return [r.cancel_at ? '해지 예정' : '구독', true];
  if (r.trial_ends_at && r.trial_ends_at > now) return [`체험 ~${shortDay(r.trial_ends_at)}`, false];
  return ['무료', false];
}
const PROVIDER_NAMES = { google: 'Google', facebook: 'Facebook', apple: 'Apple' };

const CSS = `
:root{--bg:#faf8f3;--alt:#f2eee5;--text:#2B2119;--sub:#5a4c3c;--faint:#76664f;--accent:#2F4699;--line:#ddd5c6;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--bg:#14120f;--alt:#1a1713;--text:#EDE2CB;--sub:#B5A68A;--faint:#9a8c74;--accent:#93A6E6;--line:#3a342a}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 "Pretendard Variable",Pretendard,"Noto Sans KR",system-ui,sans-serif;-webkit-text-size-adjust:100%;word-break:keep-all}
main{max-width:64rem;margin:0 auto;padding:2rem 1.5rem 4rem}
h1{font-size:1.5rem;margin:0}
p{margin:.25rem 0 1.5rem;color:var(--sub)}
a{color:var(--accent)}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:.6rem .4rem;text-align:left;border-bottom:1px solid var(--line);white-space:nowrap}
thead th{font-size:.8125rem;font-weight:600;color:var(--faint);border-bottom:1px solid var(--text)}
th.n,td.n{text-align:right}
td.no{font-weight:700}
td.on{color:var(--accent);font-weight:600}
td.id{font:.8125rem ui-monospace,Menlo,Consolas,monospace;color:var(--faint)}
tbody tr:nth-child(even){background:var(--alt)}
@media(max-width:719px){
  main{padding:1.25rem 1rem 3rem}
  table,tbody{display:block}
  thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  tbody tr{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:.4rem .375rem;padding:.75rem .5rem;border-bottom:1px solid var(--line)}
  /* 세 줄: 번호·가입·접속 / 요금·로그인·DB ID / 개수 넷 */
  td,td.n{display:block;grid-column:span 4;padding:0;border:0;text-align:left}
  td.n{grid-column:span 3}
  td::before{content:attr(data-l);display:block;font:400 .6875rem/1.5 "Pretendard Variable",Pretendard,"Noto Sans KR",system-ui,sans-serif;color:var(--faint)}
  td.no{font-size:1.0625rem}
  .c{display:none}   /* 좁은 화면은 연도 앞 두 자리를 줄인다 */
}`;

// 화면 전체를 감싼다. 스크립트·외부 요청 없음
export function page(body, status = 200) {
  return new Response(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>사용자 · Unstolen</title><style>${CSS}</style></head><body><main>${body}</main></body></html>`, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow',
      'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
    }
  });
}

export function renderUsers(users, isPro, now = Date.now()) {
  const weekAgo = now - 7 * DAY;
  const plans = users.map(r => planOf(r, now, isPro));
  const paid = plans.filter(p => p[1]).length;
  const devs = users.filter(r => r.dev).length;
  const active = users.filter(r => r.last_active_at && r.last_active_at >= weekAgo).length;
  const cell = (label, html, cls = '') => `<td${cls ? ` class="${cls}"` : ''} data-l="${label}">${html}</td>`;
  const td = (label, value, cls) => cell(label, esc(value), cls);
  const rows = users.slice(0, MAX_ROWS).map((r, i) => '<tr>'
    + td('번호', '#' + r.no, 'no')
    + cell('가입', dayCell(r.created_at))
    + cell('마지막 접속', dayCell(r.last_active_at))
    + td('요금', plans[i][0], plans[i][1] ? 'on' : '')
    + td('로그인', (r.provider || '-').split(', ').map(p => PROVIDER_NAMES[p] || p).join(', '))
    + td('DB ID 앞자리', r.id.slice(0, 8), 'id')
    + td('단어', r.words, 'n') + td('메모', r.memos, 'n') + td('번역', r.trans, 'n') + td('북마크', r.marks, 'n')
    + '</tr>').join('');
  const table = users.length
    ? `<table><thead><tr><th>번호</th><th>가입</th><th>마지막 접속</th><th>요금</th><th>로그인</th><th>DB ID 앞자리</th><th class="n">단어</th><th class="n">메모</th><th class="n">번역</th><th class="n">북마크</th></tr></thead><tbody>${rows}</tbody></table>`
    : '<p>아직 가입한 사람이 없어요.</p>';
  const more = users.length > MAX_ROWS ? ` 새로 가입한 ${MAX_ROWS}명만 보여요.` : '';
  return page(`<h1>사용자</h1><p>전체 ${users.length}명 · 최근 7일 접속 ${active}명 · 구독 ${paid}명 · 개발자 계정 ${devs}개.${more}</p>${table}`);
}
