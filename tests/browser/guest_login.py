"""Run against a fresh local cloud fixture. No real sign-in, camera, workers or network."""
import os
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright, expect


out = Path('.test-data/refine/after')
out.mkdir(parents=True,exist_ok=True)
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port = sock.getsockname()[1]
origin = f'http://127.0.0.1:{port}'
play = '/api/community/play'


def exercise(browser):
    posts, errors = [], []
    ctx = browser.new_context(viewport=dict(width=1440,height=900),reduced_motion='reduce')
    ctx.set_default_timeout(6000)
    ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
    page = ctx.new_page()
    page.on('request', lambda r: posts.append(r.url) if r.method=='POST' else None)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script('''window.unexpectedCamera=0;
      navigator.permissions.query=async()=>({state:'prompt'});
      navigator.mediaDevices.enumerateDevices=async()=>[{kind:'videoinput',deviceId:'local'}];
      navigator.mediaDevices.getUserMedia=()=>{window.unexpectedCamera++;throw Error('Unexpected camera')}''')
    def layouts(name):
        for width in (1920,1440,1024,768,390,320,720):
            page.set_viewport_size(dict(width=width,height=900))
            page.evaluate('document.fonts.ready')
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (name,width)
            assert page.evaluate("""[...document.querySelectorAll('dialog[open], .welcome-card, .guest-columns button, .guest-columns .panel, .viewer-menu')]
                .every(el=>el.scrollWidth<=el.clientWidth+2)"""),(name,width,'overflow')
            if name in ('wallet','how'):
                page.locator('.wallet' if name=='wallet' else '.play-guide').evaluate("e=>e.scrollIntoView({block:'start'})")
            if name in ('landing','guest'): page.evaluate('window.scrollTo(0,0)')
            if width in (1440,390,768):
                page.screenshot(path=out/f'{name}-{width}.png')
        page.set_viewport_size(dict(width=1440,height=900))
        page.evaluate("document.body.style.zoom='2'")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (name,'zoom')
        page.evaluate("document.body.style.zoom=''")
    def go(path):
        page.goto(origin+path,wait_until='domcontentloaded')
    def btn(label):
        return page.get_by_role('button',name=label,exact=True)
    def get(path):
        response=page.request.get(origin+path)
        assert response.ok
        return response.json()
    go('/')
    page.locator('.welcome-card').first.wait_for()
    expect(page.locator('.welcome h1')).to_have_text('Want extra fries?Chat ordered extra squats ...instead')
    expect(page.locator('.welcome .intro')).to_have_text('Let chat decide: extra squats or extra fries Get moving between games. Your camera counts the reps, and your kittens keep score.')
    layouts('landing')
    assert page.locator('.welcome-host img').evaluate("e=>getComputedStyle(e).animationName==='none' && e.currentSrc.endsWith('welcome-still.webp')")
    assert page.locator('header').evaluate('e=>e.offsetHeight===72')
    page.set_viewport_size(dict(width=320,height=640))
    menu=btn('Explore menu')
    assert menu.bounding_box()['height']>=44
    menu.focus()
    page.keyboard.press('Enter')
    expect(page.locator('#explore a').first).to_be_focused()
    page.keyboard.press('Escape')
    expect(menu).to_be_focused()
    expect(page.locator('#explore')).to_be_hidden()
    for target in ('#how','#streamers','#kittens','#faq'):
        menu.click()
        page.locator('#explore a[href="'+target+'"]').click()
        expect(page.locator('#explore')).to_be_hidden()
        assert page.url.endswith(target)
    go('/')
    page.set_viewport_size(dict(width=1440,height=900))
    page.locator('#theme-preview').select_option('night')
    page.locator('#add').click()
    page.locator('.kitten-grid button').first.click()
    for _ in range(40):
        if page.locator('dialog video').evaluate('el=>el.currentTime>0'): break
        page.wait_for_timeout(100)
    else: raise AssertionError('Preview did not play')
    page.keyboard.press('Escape')
    page.locator('header .login').click()
    page.locator('.home-profile summary').click()
    assert page.url==origin+'/' and page.request.get(origin+'/api/me').status==403
    btn('Log out').click()
    page.locator('header .login').wait_for()
    posts.clear()
    page.locator('.welcome-card').first.click()
    search=page.get_by_role('searchbox')
    search.fill('missing')
    page.get_by_text('No matching public channels.').wait_for()
    search.fill('@ui_')
    page.locator('.channel-result').click()
    page.locator('.guest-play .shop button').first.wait_for()
    layouts('guest')
    expect(page.locator('#play-steps')).to_be_visible()
    layouts('how')
    btn('How it works').click()
    page.reload()
    expect(page.locator('#play-steps')).to_be_hidden()
    btn('How it works').click()
    expect(page.locator('#play-steps')).to_be_visible()
    expect(page.locator('.shop')).to_contain_text('+1 Play squat')
    expect(page.locator('.shop')).to_contain_text('−1 Play squat')
    expect(page.locator('.shop')).not_to_contain_text('1 Play squats')
    assert page.request.get(origin+play).status==401
    catalog=get('/api/community/catalog')
    assert set(catalog)=={'channel','rewards','round','paused','help_only'}
    for index in (0,2,1):
        page.locator('.tiles button').nth(index).click()
        page.locator('.guest-exercise .wide').click()
        btn('Pause').click()
        btn('Resume').click()
        if index==1:
            btn('Done').click(timeout=15000)
        else:
            btn('Exit').click()
    item=page.locator('.guest-play .shop button').first
    item.click()
    expect(page.locator('dialog')).not_to_contain_text('Arm raises')
    expect(page.locator('dialog')).to_contain_text('5 Paw Coins')
    layouts('login')
    page.keyboard.press('Escape')
    expect(item).to_be_focused()
    btn('Join this round').click()
    btn('Maybe later').click()
    item.click()
    def cancel(route):
        response = route.fetch(max_redirects=0)
        url = response.headers['location'].split('&code=')[0]+'&error=access_denied'
        route.fulfill(response=response,headers={**response.headers,'location':url})
    page.route('**/viewer/login?*',cancel,times=1)
    page.locator('dialog a').click()
    page.get_by_text('Login cancelled. You can keep browsing.').wait_for()
    expect(page.locator('.tiles button').nth(1)).to_have_attribute('aria-pressed','true')
    item.click()
    page.locator('dialog a').click()
    expect(page.locator('dialog')).to_contain_text('5 coins short')
    expect(btn('Start earning coins')).to_be_enabled()
    expect(page.locator('dialog button').filter(has_text='Confirm redemption')).to_be_disabled()
    expect(page.locator('.tiles button').nth(1)).to_have_attribute('aria-pressed','true')
    layouts('review')
    assert not posts, posts
    assert get(play)['coins']==0 and not get(play)['joined']
    btn('Maybe later').click()
    assert 'review=' not in page.url
    page.reload()
    page.locator('.server-play .wallet').wait_for()
    assert not page.locator('dialog[open]').count()
    page.locator('.viewer-menu>button').click()
    btn('Log out').click()
    page.locator('.guest-wallet').wait_for()
    page.go_back()
    page.locator('.guest-wallet').wait_for()
    assert not page.locator('.server-play').count()
    go('/play/other')
    page.get_by_role('alert').filter(has_text='Channel unavailable.').wait_for()
    assert not page.locator('.guest-wallet').count()
    go('/viewer')
    posts.clear()
    btn('Join this round').click()
    page.locator('dialog a').click()
    expect(btn('Confirm join')).to_be_enabled()
    assert not get(play)['joined'] and not posts
    btn('Maybe later').click()
    page.locator('.server-play .shop button').first.click()
    btn('Start earning coins').click()
    expect(page.locator('#verified-exercise')).to_be_focused()
    assert page.evaluate('window.unexpectedCamera')==0 and not posts
    def price_change(route):
        snapshot=get(play)
        snapshot['rewards'][0]['price']+=1
        route.fulfill(json=snapshot)
    page.route('**/api/community/play',price_change)
    btn('Return to reward').click()
    expect(page.locator('dialog')).to_contain_text('price changed')
    expect(btn('Confirm redemption')).to_be_disabled()
    btn('Maybe later').click()
    page.unroute('**/api/community/play',price_change)
    assert get(play)['coins']==0 and not posts
    page.reload()
    page.locator('.server-play .shop button').first.click()
    btn('Start earning coins').click()
    # Fund only the disposable Play wallet through the real calibration and progress APIs.
    owner_owed = get('/api/community')['navigation']['owed']
    def submit(path, payload):
        response=page.request.post(origin+path,data=payload,headers={
            'Origin':origin,'X-CSRF-Token':get('/api/viewer')['csrf']})
        assert response.ok, (path,response.status)
        return response.json()
    run=submit('/api/viewer/start',{})['run']
    submit('/api/viewer/calibrate',dict(run_id=run['id'],standing_angle=165,squat_angle=95,duration_ms=3000))
    time.sleep(3)
    submit('/api/viewer/progress',dict(run_id=run['id'],sequence=1,count=5,elapsed_ms=5000))
    assert get(play)['coins']==5
    btn('Return to reward').click()
    expect(btn('Confirm redemption')).to_be_enabled()
    expect(page.locator('dialog')).to_contain_text('After redemption')
    assert get(play)['coins']==5 and not posts
    btn('Cancel').click()
    layouts('wallet')
    page.locator('.viewer-menu>button').click()
    btn('Log out').click()
    item.click()
    posts.clear()
    page.locator('dialog a').click()
    expect(btn('Confirm redemption')).to_be_enabled()
    assert get(play)['coins']==5 and not posts
    layouts('funded')
    btn('Confirm redemption').click()
    page.get_by_text('Redeemed · +1 Play squat',exact=True).wait_for()
    page.reload()
    page.locator('.server-play .wallet').wait_for()
    assert posts==[origin+play] and get(play)['coins']==0 and get(play)['balance']==1
    assert get('/api/community')['navigation']['owed']==owner_owed
    posts.clear()
    page.locator('.viewer-menu>button').click()
    page.get_by_text('Open streamer dashboard').click()
    page.locator('.channel-welcome').wait_for()
    layouts('host')
    page.set_viewport_size(dict(width=320,height=480))
    for option in page.locator('.channel-welcome button').all():
        option.focus()
        option.scroll_into_view_if_needed()
        expect(option).to_be_in_viewport()
        assert option.bounding_box()['height']>=44
    page.set_viewport_size(dict(width=1440,height=900))
    assert page.evaluate('window.unexpectedCamera')==0
    expect(page.locator('.channel-welcome section')).to_have_count(2)
    expect(page.locator('.channel-welcome section button')).to_have_count(5)
    assert get('/api/me')['onboarding_pending']
    assert not any('/api/community/' in path or '/api/viewer/' in path for path in posts)
    # Inspect each first-time destination in a separate tab. Keep the same
    # pending setup in the test DB until the actual Skip request below.
    for label,target in [('Manual counting','/'),('Camera counting','/camera'),
                         ('Windows Counter','/streamlabs#windows'),('Twitch events','/dashboard/settings/live-events'),
                         ('Overlay Studio','/streamlabs')]:
        setup=ctx.new_page()
        cameras=[]
        setup.expose_function('cameraRequest',lambda: cameras.append(True))
        setup.add_init_script("navigator.mediaDevices.getUserMedia=()=>{window.cameraRequest();throw Error()}")
        # NotificationBell uses POST with an empty body to read a snapshot.
        def record(r):
            if r.method!='POST': return
            if r.url==origin+'/api/studio/notifications':
                assert r.post_data_json=={}
            else: changes.append(r.url)
        setup.route('**/api/onboarding/finish',lambda r:r.fulfill(json={'ok':True}))
        changes=[]
        setup.on('request',record)
        setup.goto(page.url)
        setup.locator('.channel-welcome button').filter(has_text=label).click()
        setup.wait_for_url(origin+target)
        setup.wait_for_load_state('load')
        if target=='/camera': setup.locator('#start').wait_for()
        assert not cameras and changes==[origin+'/api/onboarding/finish'], (target,changes)
        setup.close()
    btn('Set up later').click()
    page.wait_for_url(origin+'/')
    assert not get('/api/me')['onboarding_pending']
    go('/auth/twitch?flow=welcome&next=/history')
    page.wait_for_url(origin+'/history')
    assert not page.locator('.channel-welcome').count()
    # Visit from another tab and re-check account identity on focus.
    page.route('**/api/community/catalog',lambda route: route.fulfill(status=503,body='{}'),times=1)
    go('/preview/second')
    page.locator('.server-play .wallet').wait_for()
    expect(page.locator('.viewer-menu>button')).to_contain_text('SecondViewer')
    page.locator('.server-play .shop button').first.click()
    btn('Start earning coins').click()
    expect(btn('Return to reward')).to_be_visible()
    other=ctx.new_page()
    other.goto(origin+'/preview/viewer')
    other.locator('.server-play .wallet').wait_for()
    posts.clear()
    page.evaluate("window.dispatchEvent(new Event('focus'))")
    expect(page.locator('.viewer-menu>button')).to_contain_text('LocalViewer')
    assert not posts
    expect(btn('Return to reward')).to_have_count(0)
    other.close()
    page.locator('.viewer-menu>button').click()
    btn('Log out').click()
    btn('Retry rewards').click()
    item.wait_for()
    posts.clear()
    btn('Earn Paw Coins').click()
    page.locator('dialog a').click()
    page.get_by_text('Your selection is ready.',exact=False).wait_for()
    page.locator('.server-play .wallet').wait_for()
    assert not posts
    page.locator('.viewer-menu>button').click()
    btn('Log out').click()
    page.get_by_role('link',name='Support',exact=True).click()
    page.get_by_role('link',name='Open Streamlabs').wait_for()
    posts.clear()
    btn('Log in with Twitch').click()
    expect(page.locator('dialog')).to_contain_text('No payment will be made')
    assert not posts
    page.locator('dialog a').click()
    page.get_by_role('link',name='Open Streamlabs').wait_for()
    expect(page.locator('.viewer-menu>button')).to_contain_text('LocalPlayer')
    assert page.url.endswith('#support') and not posts
    # Exercise unavailable hardware, then stress typography with response-only fixtures.
    page.add_init_script('navigator.mediaDevices.enumerateDevices=async()=>[]')
    go('/viewer')
    page.get_by_text('No camera detected.',exact=False).wait_for()
    page.locator('.server-play .shop button').first.click()
    expect(page.locator('dialog')).to_contain_text('No camera detected.')
    expect(btn('Start earning coins')).to_have_count(0)
    btn('Maybe later').click()
    def long_profile(route):
        profile=get('/api/viewer')
        profile['user']['login']='W'*25
        profile['community']['channel']='W'*25
        route.fulfill(json=profile)
    def large_wallet(route):
        snapshot=get(play)
        snapshot['coins']=123456789
        snapshot['rewards'][0].update(name='ExtraLongReward'*6,reason='')
        route.fulfill(json=snapshot)
    page.route('**/api/viewer',long_profile)
    page.route('**/api/community/play',large_wallet)
    page.reload()
    page.locator('.wallet').wait_for()
    for w in (320,390,768,1024,1440,1920):
        page.set_viewport_size(dict(width=w,height=600))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
        assert page.evaluate('''[...document.querySelectorAll('.wallet,.shop button,.duo-banner,.duo-top')]
            .every(el=>el.scrollWidth<=el.clientWidth+2)'''),w
    assert not posts
    assert not errors, errors
    print('PASS guest browsing, demo media, practice, OAuth cancellation, review, logout/back, channel isolation, join, host onboarding and deep link')
    ctx.close()


if __name__=='__main__':
    with (out.parent/'fixture.log').open('w') as log:
        server=subprocess.Popen([sys.executable,'-B','tests/manual/cloud_preview.py'],
            env=dict(os.environ,DUO_CLOUD_PORT=str(port),DUO_LOCAL_PLAY='1',DUO_WELCOME='1'),stdout=log,stderr=log)
        try:
            for _ in range(80):
                try:
                    with urlopen(origin+'/health',timeout=1): break
                except OSError:
                    if server.poll() is not None: raise
                    time.sleep(.1)
            with sync_playwright() as p:
                browser=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
                try: exercise(browser)
                finally: browser.close()
        finally:
            server.terminate()
            server.wait()
