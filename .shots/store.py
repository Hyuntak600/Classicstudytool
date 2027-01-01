# 저장 공간 탭·내 정보(주로 공부하는 언어)를 세 폭에서 찍고, 첫 안내를 끝까지 한 번 돌려 본다
src = open('.shots/shoot.py').read().split('\nwith sync_playwright() as pw:')[0]
exec(src)
EXTRA = """if(!sessionStorage.getItem('shotExtra')){sessionStorage.setItem('shotExtra','1');localStorage.setItem('memo::view-iliad1::1.1','가'.repeat(30000));localStorage.setItem('aiQueues','x'.repeat(130000));localStorage.setItem('vocabQuizSessions',JSON.stringify(Array(900).fill({t:1,ok:1,note:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'})));}"""
def account(br, w, plan, lang):
    c = br.new_context(viewport={'width': w, 'height': SIZES[w]}, locale='ko-KR', timezone_id='Australia/Sydney', service_workers='block', has_touch=w < 1000)
    c.route('**/cdn.paddle.com/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=PADDLE))
    base = route_api(True, True)
    def h(route):
        if '/api/me' in route.request.url and 'study-lang' not in route.request.url:
            d = me(True); d['store']['bytes'] = 667648
            if plan == 'free': d['plan'] = 'free'; d['trialEndsAt'] = int(time.time() * 1000) - 86400000
            if plan == 'dev': d['dev'] = True; d['plan'] = 'pro'; d['nickname'] = ''
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(d))
        return base(route)
    c.route('**/api/**', h)
    c.add_init_script(seed(True).replace('"sjPlan": "trial"', '"sjPlan": "%s"' % ('pro' if plan == 'dev' else plan))); c.add_init_script(EXTRA)
    p = c.new_page()
    p.on('pageerror', lambda e: report['errors'].append('%s %s %s: %s' % (plan, lang, w, str(e)[:200])))
    p.goto(NOW.replace('lang=ko', 'lang=' + lang), wait_until='load')
    p.wait_for_function("!document.documentElement.matches('.sj-boot, .sj-boot-out')", timeout=30000)
    p.wait_for_timeout(2500)
    return c, p
facts = []; os.makedirs(OUT + '/store', exist_ok=True)
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w in SIZES:
        for plan, lang in (('trial', 'ko'), ('dev', 'en'), ('free', 'ko')):
            try:
                c, p = account(br, w, plan, lang); p.evaluate("SJ_openAccount()"); p.wait_for_timeout(3000)
                facts.append('%d %s %s 내 정보: %s' % (w, plan, lang, p.evaluate("[...document.querySelectorAll('#sjAcctMe dl>*')].map(e=>e.textContent).join(' | ')")))
                p.screenshot(path=OUT + '/store/%s-%s-%d-info.png' % (plan, lang, w), full_page=True)
                p.click('#view-account .sj-tabs button[data-tab="2"]'); p.wait_for_timeout(1200)
                p.screenshot(path=OUT + '/store/%s-%s-%d-store.png' % (plan, lang, w), full_page=True)
                facts.append('%d %s %s 저장: %s' % (w, plan, lang, p.evaluate("""JSON.stringify({over:document.documentElement.scrollWidth-innerWidth,heads:[...document.querySelectorAll('#sjAcctStore h3')].filter(e=>e.getClientRects().length).map(e=>e.textContent+' '+getComputedStyle(e).fontSize),ring:[...document.querySelectorAll('#sjAcctStore .st-ring')].filter(e=>e.getClientRects().length).map(e=>Math.round(e.getBoundingClientRect().width)),rows:[...document.querySelectorAll('#sjAcctStore :is(.st-list,.sj-store-list) li')].filter(e=>e.getClientRects().length).map(e=>e.innerText.replace(/\\n/g,' ')),cards:[...document.querySelectorAll('#sjStoreSec,#sjAcctSync .sj-ac-sec')].filter(e=>e.getClientRects().length).map(e=>e.id+' '+Math.round(e.getBoundingClientRect().height))})""")))
                c.close()
            except Exception:
                report['errors'].append('%s %s %d %s' % (plan, lang, w, traceback.format_exc()[-600:]))
    for w in SIZES:
        grid('tour-%d' % w, '첫 안내 %dpx' % w, tour(br, w), w)
    br.close()
json.dump({'errors': report['errors'], 'facts': facts, 'notes': report['notes'], 'steps': report['steps']}, open(OUT + '/store.json', 'w'), ensure_ascii=False, indent=1)
