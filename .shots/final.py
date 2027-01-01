# 튜토리얼 다시 보기(세 폭), 제목 크기, 본문 화면의 테마 전환 시간
import statistics
src = open('.shots/shoot.py').read().split('\nwith sync_playwright() as pw:')[0]
exec(src)
PROBE = """async()=>{const gaps=[];let last,stop=false;await new Promise(r=>requestAnimationFrame(t=>{last=t;r()}));
const f=t=>{gaps.push(t-last);last=t;if(!stop)requestAnimationFrame(f)};requestAnimationFrame(f);
toggleTheme();await new Promise(r=>setTimeout(r,800));stop=true;return {max:Math.max(...gaps)}}"""
facts = []; os.makedirs(OUT + '/final', exist_ok=True)
def keep(p): return p.evaluate("JSON.stringify([localStorage.getItem('sjStudyLang'),localStorage.getItem('sjTourSeen')])")
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w in SIZES:
        try:
            c, p = open_page(br, NOW, w, seeded=False)
            p.click('#navMoreBtn'); p.wait_for_timeout(500)
            facts.append('%d 로그인 전: 다시 보기 보임=%s' % (w, p.locator('#sjTourAgain').is_visible())); c.close()
            c, p = signed(br, w); posts = []
            p.on('request', lambda r: posts.append(r.url) if 'study-lang' in r.url else None)
            p.evaluate("localStorage.setItem('sjStudyLang','la')")
            before = keep(p)
            p.click('#navMoreBtn'); p.wait_for_timeout(700)
            facts.append('%d 로그인 후: 다시 보기 보임=%s' % (w, p.locator('#sjTourAgain').is_visible()))
            p.screenshot(path=OUT + '/final/menu-%d.png' % w)
            p.click('#sjTourAgain'); p.wait_for_selector('#sjGreet', timeout=15000); p.wait_for_timeout(1500)
            p.screenshot(path=OUT + '/final/greet-%d.png' % w); p.click('#sjGreet')
            p.wait_for_selector('#sjTour .tr-box:visible', timeout=30000); p.wait_for_timeout(800)
            p.click('#langGrc > .lang-head'); p.wait_for_selector('#sjTour .tr-box:visible', timeout=30000); p.wait_for_timeout(2500)
            facts.append('%d 2단계 글: %s' % (w, p.locator('.tr-box').inner_text().replace('\n', ' ')))
            p.screenshot(path=OUT + '/final/step2-%d.png' % w)
            p.click('#sjTour .tr-skip'); p.wait_for_timeout(1500)
            facts.append('%d 건너뛴 뒤: 안내 남음=%d 저장값 그대로=%s %s study-lang 요청=%d' % (w, p.locator('#sjTour').count(), keep(p) == before, keep(p), len(posts)))
            p.evaluate("SJ_openAccount()"); p.wait_for_timeout(2000); p.click('#view-account .sj-tabs button[data-tab="2"]'); p.wait_for_timeout(800)
            facts.append('%d 제목 크기: %s' % (w, p.evaluate("[...document.querySelectorAll('#sjAcctStore h3')].filter(e=>e.getClientRects().length).map(e=>e.textContent+' '+getComputedStyle(e).fontSize).join(' / ')")))
            p.screenshot(path=OUT + '/final/store-%d.png' % w, full_page=True)
            c.close()
        except Exception:
            report['errors'].append('%d %s' % (w, traceback.format_exc()[-700:]))
    for w in SIZES:
        for tag, url in (('before', MAIN), ('after', NOW)):
            try:
                c, p = open_page(br, url, w)
                p.evaluate("showStudyView('view-iliad1')"); p.wait_for_selector('#view-iliad1 .greek-word', timeout=30000); p.wait_for_timeout(5000)
                n = p.evaluate("[document.querySelectorAll('#view-iliad1 .greek-word').length, document.querySelectorAll('*').length]")
                cdp = c.new_cdp_session(p); cdp.send('Performance.enable'); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
                m = lambda: {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
                res = []
                for i in range(3):
                    p.evaluate("document.documentElement.setAttribute('data-theme','paper')"); p.wait_for_timeout(2500)
                    a = m(); r = p.evaluate(PROBE); b = m()
                    res.append((r['max'], (b['TaskDuration'] - a['TaskDuration']) * 1000, (b['RecalcStyleDuration'] - a['RecalcStyleDuration']) * 1000))
                med = lambda k: round(statistics.median(x[k] for x in res))
                facts.append('%d %s 본문 단어 %d개·요소 %d개: 가장 긴 멈춤 %dms, 전환에 쓴 시간 %dms, 색 계산 %dms' % (w, tag, n[0], n[1], med(0), med(1), med(2)))
                if tag == 'after':
                    cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1}); p.wait_for_timeout(600); p.screenshot(path=OUT + '/final/text-%d-dark.png' % w)
                c.close()
            except Exception:
                report['errors'].append('theme %s %d %s' % (tag, w, traceback.format_exc()[-700:]))
    br.close()
json.dump({'errors': report['errors'], 'facts': facts}, open(OUT + '/final.json', 'w'), ensure_ascii=False, indent=1)
