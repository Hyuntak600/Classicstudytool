# 로그인 화면만 세 폭으로 다시 찍는다
src = open('.shots/shoot.py').read().split('\nwith sync_playwright() as pw:')[0]
exec(src)
facts = []
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w in SIZES:
        c, p = open_page(br, NOW, w, seeded=False); p.evaluate("SJ_openAccount()"); p.wait_for_timeout(2500)
        f = shot(p, 'login', w, True)
        Image.open(f).convert('RGB').save(OUT + '/raw/login-%d.jpg' % w, quality=85)
        facts.append('%d %s' % (w, p.evaluate("""()=>{const g=document.querySelector('.sj-login1'), r=e=>g.querySelector(e).getBoundingClientRect(); const b=r('.sj-login-main .sj-acct-btn'), m=r('.sj-login-main'), s=r('.sj-login-side'); return 'button '+Math.round(b.width)+'x'+Math.round(b.height)+' ratio '+(b.width/b.height).toFixed(3)+' | columns '+Math.round(m.width)+':'+Math.round(s.width)+' ratio '+(m.width/s.width).toFixed(3)+' | stacked '+(s.top>m.bottom-1)+' | gap left '+Math.round(b.x-m.x)+' right '+Math.round(m.right-b.right)+' top '+Math.round(b.y-m.y)+' empty below '+Math.round(m.bottom-b.bottom)+' | side border left '+getComputedStyle(g.querySelector('.sj-login-side')).borderLeftWidth+' top '+getComputedStyle(g.querySelector('.sj-login-side')).borderTopWidth}""")))
        c.close()
    br.close()
json.dump({'errors': report['errors'], 'overflow': report['overflow'], 'facts': facts}, open(OUT + '/login.json', 'w'), ensure_ascii=False, indent=1)
