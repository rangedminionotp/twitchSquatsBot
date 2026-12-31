"""Run against the disposable tests/manual/rollover/preview.py site only."""
from playwright.sync_api import sync_playwright

ORIGIN = 'http://127.0.0.1:18127'


def check():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True, args=[
            '--mute-audio', '--autoplay-policy=no-user-gesture-required'])
        context = browser.new_context(viewport={'width': 1440, 'height': 920})
        context.set_default_timeout(10000)
        context.route('**/*', lambda route: route.continue_()
                      if route.request.url.startswith(ORIGIN + '/') else route.abort())
        errors = []
        context.on('page', lambda page: page.on('pageerror', lambda error: errors.append(str(error))))
        page = context.new_page()
        page.goto(ORIGIN)
        assert page.locator('header span').inner_text() == 'Local rehearsal'
        assert context.request.get(ORIGIN+'/assets/Midnight.webm', max_redirects=0).status == 404
        assert context.request.get(ORIGIN+'/assets/seasonal/unknown/Midnight.webm', max_redirects=0).status == 404

        def widths(tab):
            for width in (1440,1024,720,390):
                tab.set_viewport_size({'width':width,'height':920})
                assert tab.evaluate('document.documentElement.scrollWidth <= innerWidth')

        widths(page)
        page.locator('button').click()
        page.locator('#countdown').wait_for()
        page.wait_for_timeout(1000)
        live = page.frames[-1]
        assert live.url.startswith(ORIGIN+'/overlay/')
        second = context.new_page()
        second.goto(live.url)
        live.locator('video').wait_for()
        page.wait_for_timeout(1200)
        assert live.evaluate("document.querySelector('video').currentTime") > 0.8
        assert second.locator('video').count()==1
        assert '2,070' in page.locator('#result').inner_text()
        values = live.evaluate("""()=>{
          const v=document.querySelector('video'), c=document.createElement('canvas');
          c.width=256; c.height=144;
          const x=c.getContext('2d'); x.drawImage(v,0,0,256,144);
          const a=x.getImageData(0,0,256,144).data.filter((_,i)=>i%4===3);
          return [v.videoWidth,v.videoHeight,v.volume,v.muted,v.loop,Math.min(...a),Math.max(...a),
                  v.duration,v.webkitAudioDecodedByteCount];
        }""")
        assert values[:7]==[1024,576,0.35,False,False,0,255], values
        assert 11.4 < values[7] < 11.6 and values[8]>0, values
        second.reload()
        second.get_by_text('2070',exact=True).wait_for()
        assert not second.locator('video').count()
        second.close()
        for path in ('/history',page.locator('#board').get_attribute('href')):
            tab = context.new_page()
            tab.goto(ORIGIN+path)
            tab.get_by_text('New Year Debt Penalty',exact=True).wait_for()
            widths(tab)
            if path=='/history':
                tab.get_by_text('New Year Debt Penalty',exact=True).click()
                tab.get_by_text('1070 → 2070').wait_for()
            else:
                assert '0 supporters' in tab.locator('body').inner_text()
            tab.close()
        live.locator('video').wait_for(state='detached',timeout=15000)
        live.get_by_text('2070',exact=True).wait_for()
        page.locator('#volume').fill('0')
        page.locator('button').click()
        page.frame_locator('iframe').locator('video').wait_for()
        assert page.frames[-1].evaluate("document.querySelector('video').muted")
        context.route('**/assets/seasonal/**',lambda route:route.fulfill(status=503,body=''))
        page.locator('button').click()
        page.frame_locator('iframe').get_by_text('New Year Debt Penalty · +1,000 squats').wait_for()
        page.frame_locator('iframe').get_by_text('2070',exact=True).wait_for()
        page.locator('#owed').fill('0')
        page.locator('button').click()
        page.get_by_text('Debt cleared! No penalty or animation.').wait_for()
        assert not page.frames[-1].locator('video').count()
        assert not errors,errors
        browser.close()
        print('Rollover browser checks passed',values)


if __name__=='__main__':
    check()
