import json, time, os, traceback
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

OUT = '.shots/out'; RAW = '/tmp/raw'
os.makedirs(OUT, exist_ok=True); os.makedirs(RAW, exist_ok=True)
NOW = 'http://127.0.0.1:8001/shell.html?lang=ko'
BEFORE = 'http://127.0.0.1:8002/shell.html?lang=ko'
MAIN = 'http://127.0.0.1:8003/shell.html?lang=ko'
SIZES = {1280: 800, 768: 1024, 360: 780}
report = {'errors': [], 'overflow': [], 'notes': [], 'steps': []}
# 안내 고리 가운데를 눌렀을 때 실제로 눌리는 것이 안내 대상인지 (고리 밑에 대상 말고 고정 도구줄이 있으면 inside=false)
HIT = """()=>{const r=document.querySelector('#sjTour .tr-ring'); if(!r||r.hidden) return null; const b=r.getBoundingClientRect();
const e=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2); if(!e) return null; const eb=e.getBoundingClientRect();
const inside=eb.left>=b.left-2&&eb.right<=b.right+2&&eb.top>=b.top-2&&eb.bottom<=b.bottom+2 || e.contains(document.elementFromPoint(b.x+8,b.y+8))&&eb.width<=b.width+20;
return {y:Math.round(b.y),h:Math.round(b.height),inside,hit:e.tagName+' '+String(e.className).slice(0,30)+' '+(e.textContent||'').trim().slice(0,20)}}"""

PADDLE = """window.Paddle={Environment:{set(){}},Initialize(){},PricePreview:async()=>({data:{details:{lineItems:[
{formattedTotals:{total:'US$5.99'},totals:{total:'599'}},{formattedTotals:{total:'US$55.00'},totals:{total:'5500'}}]}}})};"""

def me(idset):
    t = int(time.time() * 1000)
    return {'userId': 'preview', 'idSet': idset, 'nickname': '책벌레' if idset else '', 'plan': 'trial', 'trialEndsAt': t + 14 * 86400000,
            'canPush': True, 'dev': False, 'sub': None, 'studyLang': 'grc', 'store': {'bytes': 204800, 'rows': 120, 'maxBytes': 52428800, 'maxRows': 300000}}

def route_api(idset, logged):
    def h(route):
        u = route.request.url
        def ok(o, s=200): route.fulfill(status=s, content_type='application/json', body=json.dumps(o))
        if '/api/health' in u: return ok({'ok': True, 'login': ['google']})
        if '/api/billing/config' in u: return ok({'env': 'production', 'token': 'x', 'prices': {'month': 'm', 'year': 'y'}})
        if '/api/me' in u:
            if not logged: return ok({'error': 'auth'}, 401)
            return ok(me(idset))
        if '/api/sync' in u: return ok({'rev': 1, 'mig': [], 'items': [], 'more': False, 'count': 0, 'applied': 0, 'skipped': []})
        return ok({'ok': True})
    return h

def seed(logged):
    d = {'readPos': json.dumps({'view-iliad1': {'idx': 4, 'max': 4, 't': int(time.time() * 1000)}}),
         'vocabData': json.dumps({'iliad': {'1': [{'ref': 'Iliad 1.1', 'wIdx': 0, 'g': 'Μῆνιν', 'lemma': 'μῆνις', 'pos': '명사', 'gloss_kr': '분노', 'gloss_en': 'wrath', 'parse': '여성 단수 대격'}]}}, ensure_ascii=False)}
    if logged:
        d.update({'sjSpaceActive': 'acct', 'sjDbA': 'classicsUserData', 'sjDbD': 'classicsUserData@d', 'sjSyncOn': '1',
                  'sjLastSync': str(int(time.time() * 1000)), 'sjTourSeen': '책벌레', 'sjPlan': 'trial'})
    return "if(!sessionStorage.getItem('shotSeed')){sessionStorage.setItem('shotSeed','1');var d=%s;for(var k in d)localStorage.setItem(k,d[k]);}" % json.dumps(d) + ("""if(!localStorage.getItem('vocabLog')){var L={};[0,1,2,6,9].forEach(function(i){var x=new Date(Date.now()-i*864e5);L[x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0')]=[5,4];});localStorage.setItem('vocabLog',JSON.stringify(L));}""" if logged else '')

def open_page(br, url, w, logged=False, idset=True, seeded=True):
    ctx = br.new_context(viewport={'width': w, 'height': SIZES[w]}, locale='ko-KR', timezone_id='Australia/Sydney',
                         service_workers='block', has_touch=w < 1000)
    ctx.route('**/cdn.paddle.com/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=PADDLE))
    ctx.route('**/api/**', route_api(idset, logged))
    if seeded: ctx.add_init_script(seed(logged))
    p = ctx.new_page()
    p.on('pageerror', lambda e: report['errors'].append('%s %s: %s' % (url[-12:], w, str(e)[:200])))
    p.goto(url, wait_until='load')
    p.wait_for_function("!document.documentElement.matches('.sj-boot, .sj-boot-out')", timeout=30000)
    p.wait_for_timeout(2500)
    return ctx, p

def shot(p, name, w, full=False):
    f = '%s/%s-%d.png' % (RAW, name, w)
    p.screenshot(path=f, full_page=full)
    o = p.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    if o > 1: report['overflow'].append('%s %d: %dpx' % (name, w, o))
    return f

def font(n): return ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', n, index=1)
COL = {1280: 900, 768: 540, 360: 360}

def sheet(name, rows):
    """rows: [(label, {w: file})]"""
    blocks = []
    for label, files in rows:
        ims = []
        for w in (1280, 768, 360):
            if w not in files: continue
            im = Image.open(files[w]).convert('RGB')
            im = im.resize((COL[w], round(im.height * COL[w] / im.width)))
            ims.append((w, im.crop((0, 0, im.width, min(im.height, 2000)))))
        if not ims: continue
        h = max(i.height for _, i in ims)
        b = Image.new('RGB', (sum(COL.values()) + 80, h + 100), (90, 90, 90))
        d = ImageDraw.Draw(b); d.text((20, 10), label, font=font(30), fill='white')
        x = 20
        for w, im in ims:
            d.text((x, 56), '%dpx' % w, font=font(22), fill=(230, 230, 230)); b.paste(im, (x, 90)); x += COL[w] + 20
        blocks.append(b)
    if not blocks: return
    out = Image.new('RGB', (blocks[0].width, sum(b.height for b in blocks)), (90, 90, 90))
    y = 0
    for b in blocks: out.paste(b, (0, y)); y += b.height
    out.save('%s/%s.jpg' % (OUT, name), quality=82)

def scenes(br, url, tag):
    r = {'first': {}, 'library': {}, 'account': {}, 'vocab': {}}
    for w in SIZES:
        try:
            c, p = open_page(br, url, w, seeded=False); r['first'][w] = shot(p, tag + 'first', w); c.close()
            c, p = open_page(br, url, w); r['library'][w] = shot(p, tag + 'library', w)
            p.evaluate("openVocabHome()"); p.wait_for_timeout(2000); r['vocab'][w] = shot(p, tag + 'vocab', w, True); c.close()
            c, p = open_page(br, url, w, logged=True); p.evaluate("SJ_openAccount()"); p.wait_for_timeout(3000)
            r['account'][w] = shot(p, tag + 'account', w, True); c.close()
        except Exception:
            report['errors'].append(tag + str(w) + traceback.format_exc()[-500:])
    return r

HOVER = {}
def tour(br, w):
    frames = []
    c, p = open_page(br, NOW + '&tour=1', w, seeded=False)
    try:
        if p.locator('#sjGreet').count(): frames.append(('0 인사', shot(p, 'tour00', w)))
        p.wait_for_selector('#sjTour .tr-box:visible', timeout=30000)
        last = None; same = 0; hidden = 0
        for i in range(60):
            p.wait_for_timeout(1300)
            if not p.locator('#sjTour .tr-box:visible').count():
                hidden += 1
                if not p.locator('#sjTour').count(): report['notes'].append('%d: %s 다음에 안내가 사라짐' % (w, last)); break
                if hidden >= 8:
                    report['notes'].append('%d: %s 다음에 안내 상자가 10초 넘게 안 보임, 화면 %s' % (w, last, p.evaluate("(document.querySelector('.view.active')||{}).id")))
                    shot(p, 'tour%02d' % len(frames), w); frames.append(('(안내 상자가 안 보임)', '%s/tour%02d-%d.png' % (RAW, len(frames), w))); break
                continue
            hidden = 0
            step = p.locator('.tr-box .tr-bar span').inner_text()
            title = p.locator('.tr-box .tr-h').inner_text()
            key = step + title
            info = p.evaluate(HIT)
            if key != last:
                frames.append(('%s %s' % (step, title), shot(p, 'tour%02d' % len(frames), w))); last = key; same = 0
                report['steps'].append('%d %s %s' % (w, key, info))
                if info and not info['inside']: report['notes'].append('%d: %s 에서 가리키는 곳이 다른 것에 가려짐 %s' % (w, key, info))
            else:
                same += 1
                if same == 2 and info:
                    p.evaluate("window.scrollBy(0, %d)" % (info['y'] - SIZES[w] // 2)); p.wait_for_timeout(600); report['notes'].append('%d: %s 에서 손으로 스크롤해 넘어감 %s' % (w, key, info))
                if same >= 6: report['notes'].append('%d: 안내가 %s 에서 안 넘어감 %s' % (w, key, info)); break
            if p.locator('.tr-box .tr-end', has_text='끝내기').count(): break
            n = step.split('/')[0].strip()
            btn = p.locator('.tr-box button:not(.tr-skip)')
            if n == '1':
                p.hover('#langGrc > .lang-head'); p.wait_for_timeout(800); HOVER[w] = shot(p, 'hover', w); p.click('#langGrc > .lang-head')
            elif btn.count(): btn.first.click()
            else:
                bb = p.locator('#sjTour .tr-ring').bounding_box()
                if bb: p.mouse.click(bb['x'] + bb['width'] / 2, bb['y'] + bb['height'] / 2)
    except Exception:
        report['errors'].append('tour %d %s' % (w, traceback.format_exc()[-500:]))
        shot(p, 'tourfail', w)
    c.close()
    return frames

def grid(name, title, frames, w):
    if not frames: return
    cols = {1280: 3, 768: 4, 360: 6}[w]; cw = {1280: 640, 768: 420, 360: 300}[w]
    ch = round(SIZES[w] * cw / w)
    rows = (len(frames) + cols - 1) // cols
    out = Image.new('RGB', (cols * (cw + 16) + 16, rows * (ch + 46) + 60), (90, 90, 90))
    d = ImageDraw.Draw(out); d.text((16, 8), title, font=font(30), fill='white')
    for i, (label, f) in enumerate(frames):
        x = 16 + (i % cols) * (cw + 16); y = 60 + (i // cols) * (ch + 46)
        d.text((x, y), label, font=font(18), fill='white')
        im = Image.open(f).convert('RGB'); im = im.resize((cw, round(im.height * cw / im.width))); out.paste(im.crop((0, 0, cw, min(ch, im.height))), (x, y + 30))
    out.save('%s/%s.jpg' % (OUT, name), quality=82)

SPY = """window.__snd=0;window.__shake=0;var B=window.BaseAudioContext;if(B){var o=B.prototype.createOscillator;B.prototype.createOscillator=function(){window.__snd++;return o.apply(this,arguments)}}
var an=Element.prototype.animate;Element.prototype.animate=function(k){if(k&&k[0]&&'translate' in k[0])window.__shake++;return an.apply(this,arguments)}"""

def signed(br, w, plan='trial', motion=None):
    ctx = br.new_context(viewport={'width': w, 'height': SIZES[w]}, locale='ko-KR', timezone_id='Australia/Sydney',
                         service_workers='block', has_touch=w < 1000, reduced_motion=motion or 'no-preference', accept_downloads=True)
    ctx.route('**/cdn.paddle.com/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=PADDLE))
    base = route_api(True, True)
    def h(route):
        if '/api/me' in route.request.url and plan == 'free':
            d = me(True); d['plan'] = 'free'; d['trialEndsAt'] = int(time.time() * 1000) - 86400000
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(d))
        return base(route)
    ctx.route('**/api/**', h)
    ctx.add_init_script(seed(True).replace('"sjPlan": "trial"', '"sjPlan": "%s"' % plan))
    ctx.add_init_script(SPY)
    p = ctx.new_page()
    p.on('pageerror', lambda e: report['errors'].append('signed %s %s: %s' % (plan, w, str(e)[:200])))
    p.goto(NOW, wait_until='load')
    p.wait_for_function("!document.documentElement.matches('.sj-boot, .sj-boot-out')", timeout=30000)
    p.wait_for_timeout(2500)
    return ctx, p

ORDER = """()=>{const s=document.getElementById('sjAcctStore'); return [...s.children].map(e=>e.id||e.tagName).join(',')}"""
HEADS = """()=>[...document.querySelectorAll('#view-account h3')].filter(e=>e.getClientRects().length).map(e=>e.textContent).join(' / ')"""
VIS = """()=>['#sjAcctMe','#sjAcct .sj-ac-sub','#sjAcctFoot','#sjAcctStore','#sjStoreSec','#vhMore','#sjAcctSync'].map(q=>{const e=document.querySelector(q); return q+'='+(e&&e.getClientRects().length?1:0)}).join(' ')"""

def checks(br, w, out):
    facts = report.setdefault('facts', [])
    for plan in ('trial', 'free'):
        c, p = signed(br, w, plan); p.evaluate("SJ_openAccount()"); p.wait_for_timeout(3000)
        k = 'account' if plan == 'trial' else 'accountfree'
        if plan == 'free': out[k][w] = shot(p, k, w, True)
        facts.append('%d %s tab1 %s' % (w, plan, p.evaluate(VIS)))
        p.click('#view-account .sj-tabs button[data-tab="2"]'); p.wait_for_timeout(800)
        out[k + '2'][w] = shot(p, k + '2', w, True)
        facts.append('%d %s tab2 %s order %s' % (w, plan, p.evaluate(VIS), p.evaluate(ORDER)))
        facts.append('%d %s tab2 heads %s' % (w, plan, p.evaluate(HEADS)))
        facts.append('%d %s tab2 version %s' % (w, plan, p.evaluate("(()=>{const s=getComputedStyle(document.getElementById('view-account'),'::after'); return s.content+' '+s.display})()")))
        p.click('#view-account .sj-tabs button[data-tab="1"]'); facts.append('%d %s tab1 heads %s' % (w, plan, p.evaluate(HEADS)))
        facts.append('%d %s tab1 version %s' % (w, plan, p.evaluate("(()=>{const s=getComputedStyle(document.getElementById('view-account'),'::after'); return s.content+' '+s.display})()")))
        c.close()
    def card(motion=None, mute=False, answer='분노'):
        c, p = signed(br, w, motion=motion); p.evaluate("openVocabHome()"); p.wait_for_timeout(2000)
        p.get_by_role('button', name='시작', exact=True).click(); p.wait_for_timeout(1500)
        if mute: p.click('#fcSnd')
        p.fill('#fcKbd .fc-in', answer); p.press('#fcKbd .fc-in', 'Enter'); p.wait_for_timeout(600)
        return c, p
    def fx(p, label): facts.append('%d %s verdict=%s sound=%s shake=%s btn=%s' % (w, label, p.locator('#fcV').inner_text().replace(chr(10), ' '), p.evaluate('__snd'), p.evaluate('__shake'), p.locator('#fcSnd').inner_text()))
    c, p = card(); out['cardok'][w] = shot(p, 'cardok', w); fx(p, 'right'); c.close()
    c, p = card(answer='바다'); p.wait_for_timeout(700); out['cardno'][w] = shot(p, 'cardno', w); fx(p, 'wrong'); c.close()
    c, p = card(answer='바다', motion='reduce'); fx(p, 'wrong-reduced-motion'); c.close()
    c, p = card(mute=True); fx(p, 'right-muted'); c.close()
    c, p = signed(br, w); p.evaluate("openVocabHome()"); p.wait_for_timeout(2000)
    facts.append('%d anki %s' % (w, p.evaluate("""()=>{const a=document.querySelector('#vFull .v12-tot .sj-anki'); if(!a) return 'missing'; const r=a.getBoundingClientRect(), t=a.parentNode.querySelector('span').getBoundingClientRect(); return 'w='+Math.round(r.width)+' right='+Math.round(r.right)+' sameRow='+(r.top<t.bottom)+' bars='+document.querySelectorAll('.sj-anki-bar').length}""")))
    with p.expect_download(timeout=20000) as d: p.click('#vFull .v12-tot .sj-anki [data-k="tsv"]')
    p.wait_for_timeout(500)
    facts.append('%d anki download %s | %s' % (w, d.value.suggested_filename, p.locator('#vFull .sj-anki .sj-st').inner_text()))
    p.evaluate("renderVocabHome()"); p.wait_for_timeout(800)
    facts.append('%d anki after redraw %d' % (w, p.locator('#vFull .v12-tot .sj-anki').count()))
    c.close()

with sync_playwright() as pw:
    br = pw.chromium.launch()
    main = scenes(br, MAIN, 'main')
    fp = {}
    for w in SIZES:
        c, p = open_page(br, BEFORE + '&first=preview', w, seeded=False); fp[w] = shot(p, 'oldpreview', w); c.close()
    full = {}; pricing = {}
    now = scenes(br, NOW, '')
    for w in SIZES:
        try:
            c, p = open_page(br, NOW, w, seeded=False); full[w] = shot(p, 'firstfull', w, True); c.close()
            c = br.new_context(viewport={'width': w, 'height': SIZES[w]}, locale='ko-KR', service_workers='block')
            c.route('**/cdn.paddle.com/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=PADDLE))
            c.route('**/api/**', route_api(True, False))
            p = c.new_page(); p.goto('http://127.0.0.1:8001/pricing.html', wait_until='load'); p.wait_for_timeout(2000); pricing[w] = shot(p, 'pricing', w, True); c.close()
        except Exception:
            report['errors'].append('extra %d %s' % (w, traceback.format_exc()[-500:]))
    old = scenes(br, BEFORE, 'old')
    sheet('1-first-library', [('고친 뒤: 처음 온 사람이 보는 첫 화면 (가리는 화면 없음)', now['first']),
                              ('고치기 전: 첫 방문 시안 (?first=preview 주소에서 첫 화면을 가리던 것)', fp),
                              ('고친 뒤: 서재 (이어서 읽기만, 오늘의 1행 없음)', now['library']),
                              ('고치기 전: 서재', old['library'])])
    sheet('2-account', [('고친 뒤: 내 계정 (검은 판 하나, 연속 공부 남김)', now['account']), ('고치기 전 (새 안내도 넣기 전): 내 계정', old['account'])])
    sheet('3-vocab', [('고친 뒤: 단어장 (학습 달력 없음, Anki 단추 원래 자리)', now['vocab']), ('고치기 전: 단어장', old['vocab']), ('main (지금 사이트): 단어장', main['vocab'])])
    gate = {}; login = {}; consent = {}; card = {}; card2 = {}; ALL = {}
    for w in SIZES:
        frames = tour(br, w); ALL[w] = frames
        try:
            c, p = open_page(br, NOW, w, seeded=False); p.evaluate("SJ_openAccount()"); p.wait_for_timeout(2500)
            login[w] = shot(p, 'login', w, True)
            report.setdefault('facts', []).append('%d login version %s' % (w, p.evaluate("(()=>{const s=getComputedStyle(document.getElementById('view-account'),'::after'); return s.content+' '+s.display})()")))
            report.setdefault('facts', []).append('%d login %s' % (w, p.evaluate("""()=>['.sj-login1','.sj-login-main .sj-acct-btn','.sj-login-side'].map(q=>{const r=document.querySelector(q).getBoundingClientRect(); return q+' x='+Math.round(r.x)+' y='+Math.round(r.y)+' w='+Math.round(r.width)+' h='+Math.round(r.height)}).join(' | ')+' | heads '+[...document.querySelectorAll('#view-account h3')].filter(e=>e.getClientRects().length).map(e=>e.textContent).join(' / ')""")))
            p.get_by_role('button', name='Google로 로그인').click(); p.wait_for_timeout(1500); consent[w] = shot(p, 'consent', w, True); c.close()
        except Exception:
            report['errors'].append('login %d %s' % (w, traceback.format_exc()[-500:]))
        try:
            c, p = open_page(br, NOW, w, logged=True, idset=False); gate[w] = shot(p, 'gate', w); c.close()
        except Exception:
            report['errors'].append('gate %d %s' % (w, traceback.format_exc()[-500:]))
        path = [('가. 로그인 화면', login.get(w)), ('나. 약관 동의', consent.get(w)), ('다. 닉네임 정하기', gate.get(w))]
        grid('4-first-login-%d' % w, '첫 로그인부터 Pro까지 순서대로 %dpx (서버는 흉내, Google 로그인 창은 빠짐)' % w, [x for x in path if x[1]] + frames, w)
        try:
            c, p = open_page(br, NOW, w, logged=True); p.evaluate("openVocabHome()"); p.wait_for_timeout(2000)
            p.get_by_role('button', name='시작', exact=True).click(); p.wait_for_timeout(2000); card[w] = shot(p, 'card', w)
            p.click('#fcSkip'); p.wait_for_timeout(2000); card2[w] = shot(p, 'card2', w); c.close()
        except Exception:
            report['errors'].append('card %d %s' % (w, traceback.format_exc()[-500:]))
    more = {k: {} for k in ('account2', 'accountfree', 'accountfree2', 'cardok', 'cardno')}
    for w in SIZES:
        try: checks(br, w, more)
        except Exception: report['errors'].append('checks %d %s' % (w, traceback.format_exc()[-700:]))
    sheet('6-account-tabs', [('체험 중: 내 정보 탭', now['account']), ('체험 중: 저장 공간 탭', more['account2']), ('무료: 내 정보 탭', more['accountfree']), ('무료: 저장 공간 탭', more['accountfree2'])])
    sheet('5-word-card', [('단어 카드: 정답 보기 전', card), ('단어 카드: 정답 본 뒤', card2)])
    os.makedirs(OUT + '/raw', exist_ok=True); idx = []
    def keep(group, key, label, files):
        for w, f in files.items():
            n = 'raw/%s-%d.jpg' % (key, w)
            Image.open(f).convert('RGB').save(OUT + '/' + n, quality=85)
            idx.append({'group': group, 'key': key, 'label': label, 'w': w, 'file': n})
    keep('첫 화면과 서재', 'first', '처음 온 사람의 첫 화면', now['first'])
    keep('첫 화면과 서재', 'library', '읽던 것이 있는 서재', now['library'])
    keep('내 계정', 'account', '내 계정', now['account'])
    keep('단어장과 단어 카드', 'vocab', '단어장', now['vocab'])
    keep('단어장과 단어 카드', 'card', '단어 카드: 정답 보기 전', card)
    keep('단어장과 단어 카드', 'card2', '단어 카드: 정답 본 뒤', card2)
    G = '첫 로그인부터 Pro까지'
    keep(G, 'login', '로그인 화면', login); keep(G, 'consent', '약관 동의', consent); keep(G, 'gate', '닉네임 정하기', gate)
    order = []; rows = {}
    for w in SIZES:
        for label, f in ALL.get(w, []):
            if label not in rows: rows[label] = {}; order.append(label)
            rows[label].setdefault(w, f)
    order.sort(key=lambda l: int(l.split('/')[0].split()[0]))
    for i, label in enumerate(order): keep(G, 'tour%02d' % i, label, rows[label])
    X = '새로 더한 화면'
    keep(X, 'firstfull', '첫 화면을 끝까지 내렸을 때', full)
    keep(X, 'hover', '첫 안내 1단계: 언어 칸에 마우스를 올렸을 때', HOVER)
    keep(X, 'pricing', '가격 페이지', pricing)
    keep(X, 'account2', '내 계정: 저장 공간 탭 (Pro·체험 중)', more['account2'])
    keep(X, 'accountfree', '내 계정: 내 정보 탭 (무료)', more['accountfree'])
    keep(X, 'accountfree2', '내 계정: 저장 공간 탭 (무료)', more['accountfree2'])
    keep(X, 'cardok', '단어 카드: 맞았을 때 (딩동)', more['cardok'])
    keep(X, 'cardno', '단어 카드: 틀렸을 때 (흔들림)', more['cardno'])
    json.dump(idx, open(OUT + '/raw/index.json', 'w'), ensure_ascii=False)
    br.close()
json.dump(report, open(OUT + '/report.json', 'w'), ensure_ascii=False, indent=1)
