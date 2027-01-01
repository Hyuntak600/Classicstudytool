# 종이색→검은색 전환의 렉을 전(main)·후로 잰다. CPU 를 4배 느리게 해서 일반 기기에 가깝게.
import subprocess, statistics
src = open('.shots/shoot.py').read().split('\nwith sync_playwright() as pw:')[0]
exec(src)
PAGES = {'서재': None, '본문': "showView('view-iliad1')", '단어장': 'openVocabHome()'}
VARIANTS = {'before': (MAIN, ''), 'before-nofade': (MAIN, 'html.sj-theme-fade *,html.sj-theme-fade *::before,html.sj-theme-fade *::after{transition:none!important}'),
            'before-nooverlay': (MAIN, 'body::after{display:none!important}'), 'after': (NOW, '')}
PROBE = """async()=>{const gaps=[];let last,stop=false;await new Promise(r=>requestAnimationFrame(t=>{last=t;r()}));
const f=t=>{gaps.push(t-last);last=t;if(!stop)requestAnimationFrame(f)};requestAnimationFrame(f);
toggleTheme();await new Promise(r=>setTimeout(r,800));stop=true;
return {max:Math.max(...gaps),frames:gaps.length,slow:gaps.filter(g=>g>34).reduce((a,g)=>a+g,0),theme:document.documentElement.getAttribute('data-theme')}}"""
facts = []; os.makedirs(OUT + '/theme', exist_ok=True)
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w in SIZES:
        for tag, (url, css) in VARIANTS.items():
            for name, go in PAGES.items():
                try:
                    c, p = open_page(br, url, w)
                    if go: p.evaluate(go); p.wait_for_timeout(3000)
                    if css: p.add_style_tag(content=css)
                    n = p.evaluate("document.querySelectorAll('*').length")
                    cdp = c.new_cdp_session(p); cdp.send('Performance.enable'); cdp.send('Emulation.setCPUThrottlingRate', {'rate': 4})
                    m = lambda: {x['name']: x['value'] for x in cdp.send('Performance.getMetrics')['metrics']}
                    res = []
                    for i in range(3):
                        p.evaluate("document.documentElement.setAttribute('data-theme','paper')"); p.wait_for_timeout(900)
                        a = m(); r = p.evaluate(PROBE); b = m()
                        r['busy'] = (b['TaskDuration'] - a['TaskDuration']) * 1000; r['style'] = (b['RecalcStyleDuration'] - a['RecalcStyleDuration']) * 1000
                        res.append(r)
                    med = lambda k: round(statistics.median(x[k] for x in res))
                    facts.append({'w': w, 'v': tag, 'page': name, 'nodes': n, 'theme': res[-1]['theme'], 'maxGap': med('max'), 'slowMs': med('slow'), 'busyMs': med('busy'), 'styleMs': med('style'), 'frames': med('frames')})
                    if tag == 'after':
                        cdp.send('Emulation.setCPUThrottlingRate', {'rate': 1}); p.wait_for_timeout(600)
                        p.screenshot(path=OUT + '/theme/%s-%d-dark.png' % (name, w))
                        p.evaluate('toggleTheme()'); p.wait_for_timeout(900)
                        p.evaluate('toggleTheme()'); p.wait_for_timeout(900)
                        p.screenshot(path=OUT + '/theme/%s-%d-paper.png' % (name, w))
                    c.close()
                except Exception:
                    report['errors'].append('%s %d %s %s' % (tag, w, name, traceback.format_exc()[-600:]))
    br.close()
json.dump({'errors': report['errors'], 'facts': facts}, open(OUT + '/theme.json', 'w'), ensure_ascii=False, indent=1)
