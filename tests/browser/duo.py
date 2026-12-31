"""After a frontend build, start the Play lab and tests/manual/cloud_preview.py on loopback."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

LAB = f"http://127.0.0.1:{int(os.environ.get('PLAY_LAB_PORT',18736))}/"
CLOUD = f"http://127.0.0.1:{int(os.environ.get('DUO_CLOUD_PORT',18090))}/"
OUT = Path(os.environ.get('DUO_SCREENSHOTS','.test-data/duo-after/screens'))
OUT.mkdir(parents=True, exist_ok=True)
WIDTHS = (1440, 1024, 768, 720, 390, 360)


def verify(browser):
    context = browser.new_context(viewport={'width':1440, 'height':960}, reduced_motion='reduce')
    context.set_default_timeout(6000)
    errors = []
    context.on('page', lambda p: p.on('pageerror', lambda e: errors.append(str(e))))
    context.route('**/*', lambda r: r.continue_() if r.request.url.startswith((LAB, CLOUD)) else r.abort())
    page = context.new_page()
    page.on('response',lambda r: errors.append((r.status,r.url)) if r.status>=400 and '/assets/' in r.url else None)

    def go(path):
        page.goto(path, wait_until='domcontentloaded')
        page.locator('h1:visible').first.wait_for()

    def button(label):
        return page.get_by_role('button',name=label,exact=True)

    def click(label):
        button(label).click()

    def state():
        return page.evaluate("JSON.parse(localStorage.getItem('exerfries.play-lab.v1'))")

    def layout(name):
        page.evaluate('document.fonts.ready')
        for w in WIDTHS:
            page.set_viewport_size(dict(width=w,height=960))
            page.wait_for_timeout(90)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (name,w)
            assert page.evaluate("""() => [...document.querySelectorAll('button,a,input')].every(el=>{
                const rect=el.getBoundingClientRect()
                return !rect.width || rect.left>=-1 && rect.right<=innerWidth+1
            })"""),(name,w,'control overflow')
            assert 'Manrope' in page.locator('h1').first.evaluate('e=>getComputedStyle(e).fontFamily')
            if w in (1440,768,390):
                page.screenshot(path=OUT/f'{name}{w}.png',full_page=True)
        page.set_viewport_size(dict(width=1440,height=960))
        page.evaluate("document.body.style.zoom='2'")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (name,'zoom')
        page.evaluate("document.body.style.zoom=''")
        print('layout',name,flush=True)

    go(LAB)
    layout('play')
    page.keyboard.press('Tab')
    assert page.locator(':focus-visible').count()
    page.locator('.shop button').first.click()
    assert page.locator('dialog .primary').is_disabled()
    page.keyboard.press('Escape')
    expect(page.locator('dialog')).to_have_count(0)
    page.locator('.tiles button').nth(1).click()
    click('Start exercise')
    page.locator('a[href="#support"]').click()
    expect(page.locator('.tipActions button')).to_be_disabled()
    expect(page.locator('.tipActions button')).to_contain_text('Finish your workout')
    page.go_back()
    click('+15 reps')
    page.get_by_text('Goal reached').wait_for()
    click('Pause')
    expect(button('+15 reps')).to_be_disabled()
    click('Resume')
    click('Finish session')
    page.locator('.wallet').wait_for()
    balance=state()
    assert balance['earned']==balance['coins']==5 and balance['owed']==1070
    page.locator('.shop button').nth(1).click()
    click('Spend 3 coins')
    page.get_by_text('Reward redeemed').wait_for()
    page.keyboard.press('Escape')
    assert state()['coins']==2 and state()['owed']==1069
    page.reload()
    expect(page.locator('.wallet strong')).to_have_text('2')
    page.locator('a[href="#support"]').click()
    page.locator('.realTip').wait_for()
    layout('support')
    assert page.locator('.realTip a').get_attribute('href').startswith('https://streamlabs.com/')
    page.get_by_label('Tip amount in USD').fill('13')
    page.locator('.tipActions button').click()
    click('Back to Support')
    assert state()['owed']==1095 and state()['goal']['raised']==50
    events = []

    def lose_first_response(route):
        body = route.request.post_data_json
        if body['action'] == 'simulate':
            events.append(body['event'])
            if len(events) == 1:
                response = route.fetch()
                assert response.json()['settings']['used'] == 36
                route.abort('failed')
                return
        route.continue_()

    page.route('**/lab/donations', lose_first_response)
    page.get_by_label('Tip amount in USD').fill('5')
    page.locator('.tipActions button').click()
    expect(button('Retry tip')).to_be_visible()
    assert state()['pendingTip']['event'] == events[0]
    page.reload()
    expect(page.get_by_label('Tip amount in USD')).to_have_value('5')
    with page.expect_response(lambda r: r.url.endswith('/lab/donations') and
                              r.request.post_data_json['action']=='simulate') as response:
        click('Retry tip')
    assert response.value.json()['settings']['used'] == 36
    click('Back to Support')
    assert len(events) == 2 and events[0] == events[1]
    assert state()['owed']==1105 and state()['goal']['raised']==55
    page.unroute('**/lab/donations', lose_first_response)
    page.go_back()
    click('Reset local demo')
    click('Reset demo')
    expect(page.locator('.wallet strong')).to_have_text('0')
    other=context.new_page()
    other.goto(LAB+'#revenge')
    other.get_by_text('No volunteers yet').wait_for()
    click('Join this round')
    other.locator('.target').wait_for()
    assert other.locator('.challenge .primary').is_disabled()
    other.get_by_label('Find a viewer').fill('unknown')
    other.get_by_text('No matching viewers.').wait_for()
    other.get_by_label('Find a viewer').fill('')
    other.locator('.target').click()
    other.locator('.tiles button').nth(1).click()
    other.get_by_text('Send challenge',exact=True).click()
    page.locator('.invite').wait_for()
    assert page.locator('select').input_value()=='arms'
    page.locator('a[href="#support"]').click()
    expect(page.locator('.tipActions button')).to_be_disabled()
    expect(page.locator('.tipActions button')).to_contain_text('Respond to your challenge')
    page.go_back()
    page.locator('.invite').wait_for()
    page.locator('.invite').get_by_text('Reflect ·',exact=False).click()
    other.get_by_text('REFLECTED!').wait_for()
    assert state()['energy']==0 and state()['owed']==1075
    click('Back to Play')
    expect(other.get_by_text('REFLECTED!')).to_be_visible()
    other.get_by_text('Back to Streamer').click()
    expect(other.locator('.result')).to_have_count(0)
    expect(page.locator('.wallet')).to_be_visible()
    other.close()
    go(LAB+'#host')
    click('Log 1 squat')
    expect(page.locator('.ef-count')).to_have_text('1')
    layout('host')
    page.locator('a[href="#revenge"]').click()
    page.locator('.target').click()
    expect(button('Need more energy')).to_be_disabled()
    layout('revenge')
    page.locator('a[href="#host"]').last.click()
    page.locator('.demo-set button.flat').click()
    expect(page.locator('.ef-count')).to_have_text('6')
    go(LAB+'#revenge')
    page.locator('.target').click()
    click('Send challenge')
    page.locator('.challenge a').click()
    click('Accept challenge')
    page.locator('.stage').wait_for()
    page.get_by_label('Challenge exercise').select_option('arms')
    expect(button('+15 reps')).to_be_enabled()
    click('+15 reps')
    page.get_by_text('Challenge cleared!').wait_for()
    assert state()['coins']==5 and state()['owed']==1049
    click('Back to Play')
    page.locator('.tiles button').first.click()
    click('Start exercise')
    click('+15 reps')
    click('Finish session')
    expect(page.locator('.wallet strong')).to_have_text('20')
    page.locator('.shop button').nth(2).click()
    click('Spend 10 coins')
    page.locator('dialog video').wait_for()
    assert state()['coins']==10 and state()['owed']==1049
    page.keyboard.press('Escape')
    page.locator('.shop button').first.click()
    click('Spend 5 coins')
    page.get_by_text('Reward redeemed').wait_for()
    assert state()['coins']==5 and state()['owed']==1050
    page.keyboard.press('Escape')
    for dest in ['board','activity','history','top','home']:
        go(LAB+'#'+dest)
        page.wait_for_timeout(100)
    print('Local wallet, tip, switch, cross-tab challenge, reflect and accept passed',flush=True)
    page.evaluate("localStorage.setItem('exerfries.play-lab.v1','{')")
    page.reload()
    expect(button('Export local save')).to_be_visible()
    with page.expect_download() as download:
        click('Export local save')
    assert download.value.path().read_bytes()==b'{'
    click('Reset local demo')
    click('Reset demo')
    expect(button('Export local save')).to_have_count(0)
    page.locator('h1:visible').first.wait_for()
    assert state()['coins']==0
    go(CLOUD+'viewer')
    page.locator('.duo-viewer .login-panel').wait_for()
    assert page.locator('.camera-actions button').first.is_disabled()
    layout('viewer')
    page.get_by_role('link',name='Activity').click()
    page.locator('.leaderboard[data-metric=activity]').wait_for()
    assert not page.locator('.duo-user,.console-topbar,.wallet').count()
    tip = 'https://streamlabs.com/ui_test_only/tip'
    page.route('**/api/community', lambda r:r.fulfill(json={
        'channel':'UI_TEST_ONLY', 'community_total':0, 'navigation':{'support':tip}
    }),times=1)
    go(CLOUD+'viewer#support')
    expect(page.get_by_role('link',name='Open Streamlabs')).to_have_attribute('href',tip)
    expect(page.locator('.camera-card')).to_be_hidden()
    page.get_by_role('link',name='Play',exact=True).click()
    expect(page.locator('.camera-card')).to_be_visible()
    go(CLOUD+'preview/live')
    page.locator('#liveConsole').wait_for()
    layout('console')
    page.locator('#focusMode').click()
    expect(page.locator('.duo-banner')).to_have_count(0)
    page.keyboard.press('Escape')
    page.locator('.duo-banner').wait_for()
    page.locator('#setTarget').click()
    page.locator('#setTargetInput').fill('100')
    page.locator('#setTargetInput').press('Enter')
    expect(page.locator('#setTarget')).to_have_text('100')
    for slug,selector in [('streamlabs','.studio-grid'),('settings','[data-account-nav]'),('history','#tab-year'),('leaderboard','.ranking-metrics')]:
        go(CLOUD+'preview/'+slug)
        page.locator(selector).first.wait_for()
    page.route('**/api/viewer',lambda r:r.fulfill(status=503,json={'error':'Temporary error'}),times=1)
    go(CLOUD+'viewer')
    click('Retry')
    page.locator('.duo-user button').wait_for()
    assert page.locator('.camera-actions button').first.is_enabled()
    expect(page.locator('.privacy-card button')).to_have_count(0)
    expect(page.locator('.duo-user button')).to_be_visible()
    page.locator('.duo-user span').evaluate("el=>el.textContent='veryLongViewerName'.repeat(3)")
    page.set_viewport_size(dict(width=360,height=840))
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    # A separate viewer session can see its own action, but never exercise deletion here.
    page.route('**/api/viewer',lambda r:r.fulfill(json={
        'user':{'login':'viewer'},'can_delete':True,'csrf':'local',
        'community':{'run_target':12,'remaining_today':3,'today':57,
                     'daily_limit':60,'community_total':100}
    }),times=1)
    page.reload()
    expect(page.locator('.privacy-card button')).to_be_visible()
    expect(page.locator('.rep-orb span')).to_have_text('/ 3')
    assert not errors,errors
    print('Guest, shared activity, streamer, focus, 100 reps, full navigation, retry and long name passed')
    context.close()


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='chrome',headless=True,args=['--mute-audio'])
        verify(browser)
        browser.close()
