import json, time, os, traceback
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

OUT = '.shots/out'; RAW = '/tmp/raw'
os.makedirs(OUT, exist_ok=True); os.makedirs(RAW, exist_ok=True)
NOW = 'http://127.0.0.1:8001/shell.html?lang=ko'
BEFORE = 'http://127.0.0.1:8002/shell.html?lang=ko'
SIZES = {1280: 800, 768: 1024, 360: 780}
report = {'errors': [], 'overflow': [], 'notes': []}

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
    return "if(!sessionStorage.getItem('shotSeed')){sessionStorage.setItem('shotSeed','1');var d=%s;for(var k in d)localStorage.setItem(k,d[k]);}" % json.dumps(d)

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

def tour(br, w):
    frames = []
    c, p = open_page(br, NOW + '&tour=1', w, seeded=False)
    try:
        if p.locator('#sjGreet').count(): frames.append(('0 인사', shot(p, 'tour00', w)))
        p.wait_for_selector('#sjTour .tr-box:visible', timeout=30000)
        last = None; same = 0
        for i in range(40):
            p.wait_for_timeout(1300)
            if not p.locator('#sjTour .tr-box:visible').count(): break
            step = p.locator('.tr-box .tr-bar span').inner_text()
            title = p.locator('.tr-box .tr-h').inner_text()
            key = step + title
            if key != last:
                frames.append(('%s %s' % (step, title), shot(p, 'tour%02d' % len(frames), w))); last = key; same = 0
            else:
                same += 1
                if same >= 3: report['notes'].append('%d: 안내가 %s 에서 안 넘어감' % (w, key)); break
            if p.locator('.tr-box .tr-end').count(): break
            n = step.split('/')[0].strip()
            btn = p.locator('.tr-box button:not(.tr-skip):not(.tr-end)')
            if n == '1': p.click('#langGrc > .lang-head')
            elif btn.count(): btn.first.click()
            else:
                b = p.locator('#sjTour .tr-ring').bounding_box()
                if b: p.mouse.click(b['x'] + b['width'] / 2, b['y'] + b['height'] / 2)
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
        out.paste(Image.open(f).convert('RGB').resize((cw, ch)), (x, y + 30))
    out.save('%s/%s.jpg' % (OUT, name), quality=82)

with sync_playwright() as pw:
    br = pw.chromium.launch()
    now = scenes(br, NOW, '')
    old = scenes(br, BEFORE, 'old')
    sheet('1-first-library', [('고친 뒤: 처음 온 사람이 보는 첫 화면 (가리는 화면 없음)', now['first']),
                              ('고치기 전: 첫 화면', old['first']),
                              ('고친 뒤: 서재 (이어서 읽기만, 오늘의 1행 없음)', now['library']),
                              ('고치기 전: 서재', old['library'])])
    sheet('2-account', [('고친 뒤: 내 계정 (검은 판 하나, 연속 공부 남김)', now['account']), ('고치기 전: 내 계정', old['account'])])
    sheet('3-vocab', [('고친 뒤: 단어장 (학습 달력 없음, Anki 단추 원래 자리)', now['vocab']), ('고치기 전: 단어장', old['vocab'])])
    gate = {}
    for w in SIZES:
        frames = tour(br, w)
        grid('4-tour-%d' % w, '새 첫 안내 %dpx (확인용 가짜 계정)' % w, frames, w)
        try:
            c, p = open_page(br, NOW, w, logged=True, idset=False); gate[w] = shot(p, 'gate', w); c.close()
        except Exception:
            report['errors'].append('gate %d %s' % (w, traceback.format_exc()[-500:]))
    sheet('5-nickname', [('새 첫 안내: 로그인했는데 닉네임이 없는 분께만 뜨는 화면', gate)])
    br.close()
json.dump(report, open(OUT + '/report.json', 'w'), ensure_ascii=False, indent=1)
