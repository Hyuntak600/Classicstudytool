# 첫 안내의 파란 테두리가 화면 애니메이션보다 먼저 뜨는지 재고, 전(main)·후를 영상으로 남긴다
import subprocess
src = open('.shots/shoot.py').read().split('\nwith sync_playwright() as pw:')[0]
exec(src)
URLS = {'before': MAIN + '&tour=1', 'after': NOW + '&tour=1'}
SAMPLER = """()=>{window.__s=[];const t0=performance.now();clearInterval(window.__iv);window.__iv=setInterval(()=>{
const vis=[...document.querySelectorAll('#sjTour .tr-ring,#sjTour .tr-cell,#sjTour .tr-hole')].filter(e=>!e.hidden&&e.getClientRects().length).length;
const an=document.getAnimations().filter(a=>{const t=a.effect&&a.effect.target;return t&&a.playState==='running'&&t.closest('#view-hub')&&!(a instanceof CSSTransition)&&a.effect.getComputedTiming().iterations!==Infinity});
window.__s.push([Math.round(performance.now()-t0),vis,an.length,document.querySelector('#sjGreet')?1:0,[...new Set(an.map(a=>a.animationName||'js'))].join('+')])},40)}"""
def summary(s):
    first_hl = next((r[0] for r in s if r[1] and not r[3]), None)
    anim = [r[0] for r in s if r[2]]
    overlap = [r for r in s if r[1] and r[2] and not r[3]]
    names = sorted({n for r in s if r[4] for n in r[4].split('+')})
    return 'highlight first %s ms | screen animating %s-%s ms | samples with both %d | %s' % (first_hl, anim[0] if anim else None, anim[-1] if anim else None, len(overlap), ','.join(names))
facts = []; os.makedirs(OUT + '/anim', exist_ok=True)
with sync_playwright() as pw:
    br = pw.chromium.launch()
    for w in SIZES:
        for tag, url in URLS.items():
            try:
                ctx = br.new_context(viewport={'width': w, 'height': SIZES[w]}, locale='ko-KR', timezone_id='Australia/Sydney', service_workers='block',
                                     has_touch=w < 1000, record_video_dir='/tmp/vid', record_video_size={'width': w, 'height': SIZES[w]})
                ctx.route('**/cdn.paddle.com/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=PADDLE))
                ctx.route('**/api/**', route_api(True, False))
                t0 = time.time(); p = ctx.new_page()
                p.on('pageerror', lambda e: report['errors'].append(str(e)[:200]))
                p.goto(url, wait_until='load')
                p.wait_for_selector('#sjGreet', timeout=30000); p.wait_for_timeout(1500)
                p.evaluate(SAMPLER); start = time.time() - t0
                p.click('#sjGreet'); p.wait_for_timeout(3000)
                facts.append('%d %s 1단계: %s' % (w, tag, summary(p.evaluate('window.__s'))))
                shot(p, 'anim1-' + tag, w)
                p.evaluate(SAMPLER)
                p.click('#langGrc > .lang-head'); p.wait_for_timeout(250); p.screenshot(path=OUT + '/anim/%s-%d-mid.png' % (tag, w)); p.wait_for_timeout(4000)
                facts.append('%d %s 2단계: %s' % (w, tag, summary(p.evaluate('window.__s'))))
                p.screenshot(path=OUT + '/anim/%s-%d-end.png' % (tag, w))
                video = p.video.path(); ctx.close()
                subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', '%.2f' % max(0, start - 0.5), '-i', video, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '28', '-movflags', '+faststart', OUT + '/anim/%s-%d.mp4' % (tag, w)], check=True)
            except Exception:
                report['errors'].append('%s %d %s' % (tag, w, traceback.format_exc()[-600:]))
    br.close()
json.dump({'errors': report['errors'], 'facts': facts}, open(OUT + '/anim.json', 'w'), ensure_ascii=False, indent=1)
