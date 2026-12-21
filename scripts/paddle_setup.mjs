// Paddle 상품·가격 만들기 (전체 서재 하나, 월·연, 통화별 가격 — BUSINESS.md 3단계 구독 표)
//   .env 에 PADDLE_API_KEY 를 넣고:  node scripts/paddle_setup.mjs            (샌드박스)
//                                    node scripts/paddle_setup.mjs --live     (실제 계정, 출시 때)
// 이미 있으면 다시 만들지 않는다. 끝나면 가격 ID 네 개를 출력한다(공개 값, wrangler.jsonc 에 넣음).
// 체험용 가격(…_TRIAL)은 14일 체험이 붙은 같은 가격 — 체험 중에 구독하면 이걸 쓰고, 서버가 첫 결제일을 남은 체험 끝 날로 옮긴다.
import fs from 'node:fs';

const live = process.argv.includes('--live');
const BASE = live ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
const env = Object.fromEntries((fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8') : '').split(/\r?\n/)
  .map(l => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(m => [m[1], m[2].replace(/^["']|["']$/g, '')]));
const KEY = process.env.PADDLE_API_KEY || env.PADDLE_API_KEY;
if (!KEY) { console.error('.env 에 PADDLE_API_KEY= 값이 없어요.'); process.exit(1); }

const NAME = 'Unstolen All-Archive Pro';
const EURO = ['AT', 'BE', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'SK', 'SI', 'ES'];
// 금액은 가장 작은 단위(센트 등). KRW 는 소수점이 없다.
const PLANS = {
  month: { usd: '599', over: [[['AU'], '900', 'AUD'], [EURO, '599', 'EUR'], [['GB'], '499', 'GBP'], [['KR'], '8900', 'KRW'], [['CN'], '3800', 'CNY']] },
  year:  { usd: '5500', over: [[['AU'], '7900', 'AUD'], [EURO, '5500', 'EUR'], [['GB'], '4500', 'GBP'], [['KR'], '79000', 'KRW'], [['CN'], '36800', 'CNY']] }
};

async function api(method, path, body) {
  const r = await fetch(BASE + path, { method, headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(method, path, r.status, JSON.stringify(j.error || j)); process.exit(1); }
  return j.data;
}

let product = (await api('GET', '/products?status=active&per_page=200')).find(p => p.name === NAME);
if (!product) product = await api('POST', '/products', { name: NAME, tax_category: 'saas', description: 'Sync notes, translations and word lists across devices.' });
console.log('상품', product.id);
const prices = await api('GET', `/prices?product_id=${product.id}&status=active&per_page=200`);
const ids = {};
for (const trial of [false, true]) for (const [interval, p] of Object.entries(PLANS)) {
  let price = prices.find(x => x.billing_cycle && x.billing_cycle.interval === interval && x.billing_cycle.frequency === 1 && !!x.trial_period === trial);
  if (!price) price = await api('POST', '/prices', {
    product_id: product.id,
    description: `All-Archive Pro ${interval === 'month' ? 'monthly' : 'yearly'}${trial ? ' (first charge after trial)' : ''}`,
    name: interval === 'month' ? 'Monthly' : 'Yearly',
    ...(trial ? { trial_period: { interval: 'day', frequency: 14, requires_payment_method: true } } : {}),
    unit_price: { amount: p.usd, currency_code: 'USD' },
    unit_price_overrides: p.over.map(([country_codes, amount, currency_code]) => ({ country_codes, unit_price: { amount, currency_code } })),
    billing_cycle: { interval, frequency: 1 },
    tax_mode: 'location'   // 호주·유럽·영국은 세금 포함 가격, 미국은 별도(나라 관행대로)
  });
  ids[interval + (trial ? '_trial' : '')] = price.id;
}
console.log(`\n여기 네 줄을 알려 주세요(공개 값이에요):\nPADDLE_PRICE_MONTH=${ids.month}\nPADDLE_PRICE_YEAR=${ids.year}\nPADDLE_PRICE_MONTH_TRIAL=${ids.month_trial}\nPADDLE_PRICE_YEAR_TRIAL=${ids.year_trial}`);
