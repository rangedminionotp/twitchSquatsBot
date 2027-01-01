"""Exercise a built Studio against an isolated server. Requires Chrome and Playwright."""
import os
import socket
import sys
import tempfile
import threading
from pathlib import Path
sys.path.insert(0,str(Path.cwd()))
from playwright.sync_api import sync_playwright
from squat_capture.cloud import server
from reward_editors import check_reward_editors
from live_control import check_live_control
from squat_capture.shared.web import control_panel
from squat_capture.cloud.store import Store
from squat_capture.cloud.integrations.donations.donations import Donations
from squat_capture.cloud.integrations.donations.donation_workers import TenantSupport
from squat_capture.cloud.overlay.studio.studio_schema import ASSETS
from cryptography.fernet import Fernet
from unittest.mock import Mock
out=Path(tmp_out) if (tmp_out:=os.environ.get('STUDIO_SHOTS')) else None
server.REACT_ENTRY=control_panel.REACT_ENTRY=Path('frontend/dist/app.js').resolve()
assert server.REACT_ENTRY.exists()
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    key=Fernet.generate_key()
    db=Store(Path(tmp)/'test.sqlite',key)
    login=db.login({'user_id':'11','login':'preview_cat'}, {'access_token':'LOCAL-ONLY'})
    db.finish_onboarding('11')
    db.set_owed('11',123)
    db.save_rules('11',dict(db.rules('11'),trigger_mode='both',gift_reps=3,gift_unit=1,bonuses=[]))
    token=db.rotate_overlay('11')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    origin='http://127.0.0.1:'+str(port)
    config=server.Settings(origin,'test-client','test-secret',key.decode(),str(db.path),development=True,community_owner_id='11',local_eventsub=True)
    api=Mock()
    api.rewards.return_value=[dict(id='beans-a',title='Coffee break',cost=100,enabled=True),dict(id='beans-b',title='Coffee break',cost=200,enabled=True)]
    http=server.ThreadingHTTPServer(('127.0.0.1',port),server.make_handler(config,db,Mock(),twitch_data=api))
    threading.Thread(target=http.serve_forever,daemon=True).start()
    browser=p.chromium.launch(channel='chrome',headless=True,args=['--autoplay-policy=no-user-gesture-required','--mute-audio'])
    context=browser.new_context(viewport={'width':1440,'height':1000})
    context.set_default_timeout(9000)
    context.add_cookies([dict(name='sc_session',value=login,url=origin)])
    context.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
    context.add_init_script("""window.sounds=[];document.addEventListener('playing',e=>{if (e.target.tagName==='AUDIO') sounds.push([e.target.src.split('/').pop(),e.target.volume])},true);""")
    check_live_control(context, origin)
    assert db.profile('11')['owed'] == 123
    # Exercise real pushState and popstate changes, including settings without a full reload.
    route_page=context.new_page()
    route_page.goto(origin+'/',wait_until='domcontentloaded')
    def check_title(label):
        route_page.wait_for_function("label => document.title === 'Exerfries · ' + label",arg=label)
    check_title('Live control')
    for path,label in [('/leaderboard','Leaderboard'),('/history','History')]:
        route_page.locator(f'.nav-item[href="{path}"]').click()
        check_title(label)
    for tab,label in [('recap','Stream recap'),('year','Year in review')]:
        route_page.locator('#tab-'+tab).click()
        check_title(label)
    route_page.go_back(wait_until='commit')
    check_title('Stream recap')
    route_page.go_forward(wait_until='commit')
    check_title('Year in review')
    route_page.locator('.nav-item[href="/streamlabs"]').click()
    check_title('Overlay Studio')
    route_page.locator('.studio-grid').wait_for()
    route_page.goto(origin+'/dashboard/settings',wait_until='domcontentloaded')
    check_title('Overview')
    for panel,label in [('live-events','Live events'),('privacy','Privacy'),('reward-rules','Reward rules')]:
        route_page.locator(f'[data-account-nav="{panel}"]').click()
        check_title(label)
    link=route_page.locator('#streamlabsEnabledStatus')
    link.wait_for()
    route_page.evaluate('document.fonts.ready')
    for width in (1440,1024,390,720):
        route_page.set_viewport_size(dict(width=width,height=940))
        assert route_page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert link.evaluate('el=>el.getBoundingClientRect().right <= el.parentElement.getBoundingClientRect().right + 1')
        if out:
            route_page.locator('#paidRuleFields').screenshot(path=out/f'paid-{width}.png')
    route_page.close()
    print('Console and account tab titles, back/forward and donation badge layout passed')
    page=context.new_page()
    page.on('pageerror',lambda e:print('JS error:',str(e)[:150]))
    page.goto(origin+'/streamlabs',wait_until='domcontentloaded')
    errors=[]
    writes=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('request',lambda req:writes.append(req.url) if req.method=='POST' and not req.url.endswith('/api/studio/notifications') else None)
    page.wait_for_selector('.studio-grid')
    page.wait_for_timeout(200)
    def shot(name):
        if out:
            page.evaluate('window.scrollTo(0,0)')
            page.wait_for_timeout(250)
            page.screenshot(path=out/('studio-'+name+'.png'))
    nav=page.locator('.st-nav')
    edit=page.locator('.design-fields')
    sim=page.locator('.st-simulator')
    def click(parent,text):
        parent.get_by_role('button',name=text,exact=True).click()
    def apply():
        with page.expect_response('**/api/studio/apply') as saved:
            click(page.locator('.st-toolbar'),'Save & apply')
        assert saved.value.ok,saved.value.status
        page.locator('.st-toolbar').get_by_text('Saved',exact=True).wait_for()
    def video(target,clip):
        target.wait_for_function("""id=>[...document.querySelectorAll('.cloud-daydream video')].some(v=>v.src.endsWith(id+'.webm') && v.currentTime>0 && v.webkitAudioDecodedByteCount>0)""",arg=clip)
    assert page.title() == 'Exerfries · Overlay Studio'
    assert sim.locator('p.ef-caption').count() == 1
    shot('appearance')
    stage=page.locator('.design-preview')
    for color in ('Dark','Light','Transparent'):
        click(stage,color+' background')
        assert stage.locator('.design-stage').get_attribute('data-surface')==color
    for control in ('Zoom out','Actual size','Zoom in','Fit to preview','Fullscreen preview','Exit fullscreen'):
        click(stage,control)
    assert page.locator('.camera-source').count()==1
    assert page.locator('.windows-counter').count()==1
    assert page.evaluate("document.fonts.check('500 14px Inter') && document.fonts.check('700 20px Manrope')")
    click(page.locator('.st-toolbar'),'Discard')
    assert edit.locator('.design-themes button').count()==9
    click(edit,'Content')
    assert edit.locator('.design-checks input').count()>=6
    click(edit,'Pixel cat')
    assert edit.locator('.design-cats button').count()==4
    click(edit,'Style')
    edit.locator('.design-layout button').nth(1).press('Enter')
    assert stage.locator('.cloud-counter').get_attribute('data-layout')=='vertical'
    click(nav,'Default alerts')
    mixer=page.locator('.st-defaults')
    assert mixer.locator('.alert-event').count()==3
    mixer.locator('[data-event="set"] .event-choice').click()
    assert mixer.locator('.sub-pick').count()==4
    mixer.locator('summary').click()
    click(page.locator('.st-toolbar'),'Discard')
    click(page.locator('.st-toolbar'),'Templates')
    lib=page.locator('.st-library')
    lib.locator('.st-library-grid button').first.click()
    page.locator('.st-toolbar .btn-primary').wait_for()
    writes.clear()
    nav.get_by_text('Gift subs',exact=True).click()
    for w,h in [(1440,1080),(1024,800),(390,844),(720,480),(1440,1080)]:
        page.set_viewport_size(dict(width=w,height=h))
        page.wait_for_timeout(180)
        print('viewport',w,page.evaluate('document.documentElement.scrollWidth'))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        shot(str(w))
        if out and w==390:
            page.locator('.studio-grid').screenshot(path=out/'studio-mobile.png')
    click(edit,'Add tier')
    page.get_by_label('Minimum quantity').fill('20')
    assert edit.get_by_role('button',name='Add',exact=True).is_disabled()
    page.get_by_label('Minimum quantity').fill('25')
    click(edit,'Add')
    click(edit,'Choose clips')
    clips=edit.locator('.st-choices button[aria-label^="Preview "]')
    assert clips.count()==len(ASSETS)
    poster=edit.get_by_role('button', name='Keyboard Warrior',exact=True).locator('img')
    poster.scroll_into_view_if_needed()
    poster.evaluate('el=>el.decode()')
    assert poster.evaluate('el=>el.naturalWidth>0 && el.naturalWidth/el.naturalHeight===1.5')
    for b in clips.all():
        count=page.evaluate('sounds.length')
        b.click()
        if page.locator('.cloud-daydream canvas').count():
            page.wait_for_function("n=>sounds.length>n",arg=count)
        else:
            page.wait_for_function("""()=>[...document.querySelectorAll('.cloud-daydream video')].some(v=>v.currentTime>0 && v.webkitAudioDecodedByteCount>0)""")
    assert len({entry[0] for entry in page.evaluate("sounds")})==4
    print(len(ASSETS),'individual auditions including 4 sprite sounds passed')
    click(edit,'Choco Rush')
    click(edit,'Done')
    click(edit,'Edit tier')
    edit.get_by_label('Minimum quantity').fill('26')
    click(edit,'Update')
    click(edit,'26+')
    click(edit,'Remove tier')
    sim.get_by_label('Quantity').fill('26')
    sim.get_by_text('20+ · Play animation').wait_for()
    click(page.locator('.st-toolbar'),'Undo')
    click(page.locator('.st-toolbar'),'Undo')
    click(edit,'25+')
    edit.get_by_role('slider',name='Volume').fill('63')
    edit.get_by_role('slider',name='Opacity').fill('0')
    click(page.locator('.st-toolbar'),'Undo')
    assert edit.get_by_role('slider',name='Opacity').input_value()=='100'
    click(page.locator('.st-toolbar'),'Redo')
    assert edit.get_by_role('slider',name='Opacity').input_value()=='0'
    for n,clip in [(24,'night-shift'),(25,'choco-rush'),(49,'choco-rush'),(50,'duplication-glitch'),(100,'golden-kitten')]:
        sim.get_by_label('Quantity').fill(str(n))
        click(sim,'Run test')
        video(page,clip)
        if clip=='choco-rush':
            assert page.locator('.cloud-daydream video').evaluate('el=>el.volume===0.63 && el.parentElement.style.opacity==="0"')
    page.emulate_media(reduced_motion='reduce')
    click(sim,'Run test')
    page.locator('.cloud-daydream img').wait_for()
    page.emulate_media(reduced_motion='no-preference')
    page.route('**/golden-kitten.webm',lambda route:route.abort())
    click(sim,'Run test')
    page.locator('.cloud-daydream img').wait_for()
    page.locator('.cloud-daydream').wait_for(state='detached',timeout=11500)
    page.unroute('**/golden-kitten.webm')
    assert not writes,writes
    assert db.profile('11')['owed']==123
    print('tiers and preview isolation passed')
    click(nav,'Add event rules')
    click(nav.locator('.st-add'),'Channel Points')
    edit.get_by_label('Event name').fill('ExtraLongChannelPointRewardLabelThatMustWrap')
    page.set_viewport_size(dict(width=390,height=844))
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.set_viewport_size(dict(width=1440,height=1080))
    edit.get_by_label('Event name').fill('Coffee break')
    edit.get_by_label('Twitch reward',exact=True).select_option('beans-b')
    edit.get_by_role('combobox',name='Action').select_option('message')
    edit.get_by_label('Text',exact=True).fill('Coffee time!')
    click(edit,'Preview rule')
    page.locator('.studio-message').get_by_text('Coffee time!').or_(page.locator('.studio-message')).first.wait_for()
    edit.get_by_role('combobox',name='Action').select_option('pulse')
    click(edit,'Preview rule')
    page.locator('.studio-pulse').wait_for()
    click(page.locator('.st-toolbar'),'Undo')
    assert edit.get_by_label('Text',exact=True).input_value()=='Coffee time!'
    page.get_by_role('button',name='Edit Squats owed',exact=True).click()
    click(edit,'Duplicate layer')
    click(edit,'Move down')
    edit.locator('summary').click()
    edit.get_by_label('New metric').fill('Coffee cups')
    click(edit,'Add metric')
    edit.get_by_label('Preview value').fill('42')
    edit.get_by_label('Data source').select_option(label='Coffee cups')
    assert page.locator('.design-preview .cloud-debt').all_text_contents()==['123','42']
    nav.get_by_text('Stream stats',exact=True).click()
    edit.get_by_role('button',name='Coffee cups',exact=True).click()
    assert '42' in page.locator('.design-preview .studio-stats').inner_text()
    nav.get_by_text('Current set',exact=True).click()
    edit.get_by_label('Current value').select_option(label='Coffee cups')
    edit.get_by_label('Target').select_option(label='Squats owed')
    assert '42 / 123' in page.locator('.design-preview .studio-progress').inner_text()
    assert not writes,writes
    click(page.locator('.st-toolbar'),'Templates')
    dlg=page.locator('.st-library')
    dlg.get_by_label('Copy name').fill('Saved coffee')
    click(dlg,'Save a copy')
    dlg.get_by_text('Saved coffee',exact=True).wait_for()
    assert not db.broadcaster_overlay('11').get('theme')
    with page.expect_download() as download:
        click(dlg,'Export template')
    payload=Path(download.value.path()).read_text()
    assert 'beans-b' not in payload and 'bindings' not in payload
    dlg.locator('input[type=file]').set_input_files(dict(name='bad.json',mimeType='application/json',buffer=b'{"version":99}'))
    dlg.get_by_text('Cannot open',exact=False).wait_for()
    click(dlg,'Close templates')
    assert page.locator('.design-preview .cloud-debt').all_text_contents()==['123','42']
    readers=[]
    for i in range(2):
        reader=context.new_page()
        reader.on('pageerror',lambda e:errors.append(str(e)))
        reader.goto(origin+'/overlay/'+token,wait_until='domcontentloaded')
        reader.locator('.cloud-debt').wait_for()
        readers.append(reader)
    apply()
    for reader in readers:
        reader.locator('.studio-stack').wait_for()
        assert reader.locator('.cloud-debt').all_text_contents()==['123','—']
    page.reload(wait_until='domcontentloaded')
    nav.get_by_text('Gift subs',exact=True).click()
    click(edit,'25+')
    assert edit.get_by_role('slider',name='Opacity').input_value()=='0'
    click(page.locator('.st-toolbar'),'Templates')
    dlg.get_by_text('Saved coffee',exact=True).wait_for()
    click(dlg,'Close templates')
    db.receive_event('11','channel.channel_points_custom_reward_redemption.add','notice',
                     dict(id='test-coffee',broadcaster_user_id='11',reward={'id':'beans-b'}))
    for reader in readers:
        reader.locator('.studio-message').wait_for()
        assert 'Coffee time!' in reader.locator('.studio-message').inner_text()
    assert db.profile('11')['owed']==123
    db.receive_event('11','channel.subscription.gift','batch',dict(broadcaster_user_id='11',user_name='Viewer',total=25))
    for reader in readers:
        video(reader,'choco-rush')
        assert reader.locator('.cloud-daydream video').evaluate('el=>el.volume===0.63 && el.parentElement.style.opacity==="0"')
        assert '+75' in reader.locator('.dream-caption').inner_text()
    print('binding, reload, dual SSE and actual settlement passed')
    before=db.profile('11')['owed']
    for reader in readers:
        reader.locator('.cloud-daydream video').wait_for(state='detached',timeout=16000)
    page.locator('.st-toolbar .open-sender').click()
    sender=page.locator('.animation-sender[open]')
    sender.locator('.st-broadcast summary').click()
    saved=sender.locator('.st-broadcast .st-choice').filter(has_text='Gift subs')
    for tier,clip in [('25+','choco-rush'),('50+','duplication-glitch')]:
        with page.expect_response('**/api/overlay/preview-rule') as sent:
            click(saved,tier)
        assert sent.value.ok,sent.value.status
        for reader in readers:
            video(reader,clip)
            assert reader.locator('.cloud-daydream video').count()==1
    assert db.profile('11')['owed']==before
    print('manual saved rules, replacement and unchanged balance passed')
    page.keyboard.press('Escape')
    edit.get_by_label('Volume',exact=True).fill('22')
    page.route('**/api/studio/apply',lambda route:route.abort())
    click(page.locator('.st-toolbar'),'Save & apply')
    page.get_by_text('Could not apply.',exact=False).first.wait_for()
    assert edit.get_by_label('Volume',exact=True).input_value()=='22'
    assert db.profile('11')['owed']==before
    print('failed apply retained local draft')
    page.unroute('**/api/studio/apply')
    click(page.locator('.st-toolbar'),'Discard')
    click(page.locator('.st-toolbar'),'Templates')
    dlg.locator('input[type=file]').set_input_files(dict(name='import.json',mimeType='application/json',buffer=payload.encode()))
    dlg.wait_for(state='hidden')
    nav.get_by_text('Gift subs',exact=True).click()
    click(edit,'25+')
    assert edit.get_by_label('Opacity',exact=True).input_value()=='0'
    nav.get_by_text('Coffee break',exact=True).click()
    assert edit.get_by_label('Twitch reward',exact=True).input_value()==''
    assert db.profile('11')['owed']==before
    reward=edit.get_by_role('combobox',name='Twitch reward',exact=True)
    refresh=edit.get_by_role('button',name='Refresh Twitch rewards')
    def reload_rewards(rows):
        api.rewards.return_value=rows
        with page.expect_response('**/api/rewards'):
            refresh.click()
        refresh.wait_for()
        edit.get_by_text('Checking Twitch…').wait_for(state='hidden')

    inventory=api.rewards.return_value
    reload_rewards([])
    edit.get_by_text('No enabled rewards.',exact=False).wait_for()
    assert reward.is_disabled()
    reload_rewards(inventory)
    assert reward.input_value()==''
    assert len(set(reward.locator('option').all_text_contents()))==3
    reward.select_option('beans-a')
    edit.get_by_role('combobox',name='Action').select_option('clip')
    click(edit,'Choose clips')
    click(edit,'Keyboard Warrior')
    click(edit,'Done')
    volume=edit.get_by_role('slider',name='Volume')
    volume.fill('65')
    for w in [1440,1024,390,720,1440]:
        page.set_viewport_size(dict(width=w,height=900))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    for reader in readers:
        reader.locator('.cloud-daydream').wait_for(state='detached',timeout=16000)
        reader.evaluate("""window.plays=0;document.addEventListener('playing',e=>{
          if(e.target.tagName==='VIDEO' && e.target.src.endsWith('keyboard-warrior.webm')) plays++;
        },true)""")
    writes.clear()
    click(edit,'Preview rule')
    video(page,'keyboard-warrior')
    assert page.locator('.cloud-daydream video').evaluate('v=>v.volume===0.65 && !v.muted')
    assert not writes and not any(r.evaluate('plays') for r in readers)
    volume.fill('0')
    apply()
    api.rewards.return_value=[dict(inventory[0],title='Changed title'),inventory[1]]
    page.reload(wait_until='domcontentloaded')
    nav.get_by_text('Coffee break',exact=True).click()
    edit.get_by_text('Linked.',exact=False).wait_for()
    assert reward.input_value()=='beans-a' and 'Changed title' in reward.inner_text()
    assert volume.input_value()=='0'
    click(edit,'Preview rule')
    video(page,'keyboard-warrior')
    assert page.locator('.cloud-daydream video').evaluate('v=>v.volume===0 && v.muted')
    reload_rewards([inventory[1]])
    edit.get_by_text('Disconnected.',exact=False).wait_for()
    assert reward.input_value()=='beans-a'
    page.route('**/api/rewards',lambda r:r.fulfill(status=403,json={'code':'authorize','error':'Authorize Twitch to load your channel rewards.'}))
    refresh.click()
    edit.get_by_text('Authorize Twitch',exact=False).wait_for()
    page.unroute('**/api/rewards')
    reload_rewards([inventory[1]])
    reward.select_option('beans-b')
    volume.fill('65')
    apply()
    assert not any(r.evaluate('plays') for r in readers)
    notice=dict(id='reaction',broadcaster_user_id='11',reward={'id':'beans-b'})
    for transport in ['one','retry']:
        assert db.receive_event('11','channel.channel_points_custom_reward_redemption.add',transport,notice)==(transport=='one')
    for reader in readers:
        video(reader,'keyboard-warrior')
        assert reader.locator('.cloud-daydream video').evaluate('v=>v.volume===0.65')
    for reader in readers:
        reader.locator('.cloud-daydream').wait_for(state='detached',timeout=11000)
        assert reader.evaluate('plays')==1
    assert db.profile('11')['owed']==before
    click(edit,'Remove rule')
    apply()
    assert not db.broadcaster_overlay('11').get('signals')
    print('Channel Points discovery, reconnect, isolated audition, mute, dual SSE playback and removal passed')
    # Local Streamlabs adapter, no external sockets or live payments.
    tips = context.new_page()
    tips.on('pageerror', lambda e: errors.append(str(e)))
    tips.goto(origin+'/dashboard/settings/donations', wait_until='domcontentloaded')
    tips.locator('#tip-total').get_by_text('+10 squats').wait_for()
    assert tips.title() == 'Exerfries · Donations'
    tips.locator('[data-account-nav="reward-rules"]').click()
    badge = tips.locator('#streamlabsEnabledStatus')
    tips.locator('#streamlabsEnabledStatus[data-state=unlinked]').wait_for()
    assert tips.title() == 'Exerfries · Reward rules'
    tips.locator('#streamlabsEnabled').click()
    assert badge.inner_text() == 'Not connected'
    tips.locator('#discardRules').click()
    badge.click()
    assert tips.title() == 'Exerfries · Donations'
    tips.locator('.console-topbar').wait_for()
    tips.evaluate('document.fonts.ready')
    assert tips.locator('#tip-value').input_value() == '5.00'
    assert 'No limits' in tips.locator('.tip-limits summary').inner_text()
    tips.locator('#tip-value').fill('500')
    assert tips.locator('#tip-total').inner_text() == '+1000 squats'
    assert tips.locator('#tip-breakdown').inner_text() == '1000 base + 0 bonus'
    assert 'daily allowance' not in tips.locator('#tip-preview-rate').inner_text()
    for width in (1440,1024,390,720,1440):
        tips.set_viewport_size(dict(width=width,height=960))
        assert tips.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert tips.locator('#tip-currency').evaluate('el=>el.offsetHeight<=parseFloat(getComputedStyle(el).lineHeight)+1')
        if out:
            tips.screenshot(path=out/f'tips-{width}.png',full_page=True)
    rate = tips.locator('#donations form').first
    unit, currency, reps = (rate.locator(f'[name={key}]') for key in ('unit', 'currency', 'squats'))
    total = tips.locator('#tip-total')
    quick = tips.get_by_role('group', name='Quick tip amounts')
    for value in (1,5,10,25,50):
        click(quick, '$'+str(value))
        assert quick.locator('[aria-pressed=true]').inner_text() == '$'+str(value)
        assert total.inner_text() == f'+{value*2} squats'
    tips.locator('#tip-value').fill('3.99')
    assert not quick.locator('[aria-pressed=true]').count() and total.inner_text() == '+6 squats'
    click(quick,'$5')
    assert not rate.get_by_role('button',name='Save changes').is_visible()
    unit.fill('2.50')
    reps.fill('3')
    currency.fill('cad')
    assert total.inner_text() == '+6 squats'
    assert 'unsaved changes' in tips.locator('#tip-preview-rate').inner_text()
    assert tips.locator('#tip-currency').inner_text() == 'CAD'
    currency.fill('eur')
    click(quick,'€5')
    assert total.inner_text() == '+6 squats' and tips.locator('#tip-symbol').inner_text() == '€'
    reps.fill('1.5')
    assert not total.inner_text() and rate.get_by_role('button',name='Save changes').is_disabled()
    click(rate, 'Discard')
    assert (unit.input_value(),currency.input_value(),reps.input_value()) == ('1','USD','2')
    assert total.inner_text() == '+10 squats'
    tips.locator('#tip-value').fill('10.75')
    assert total.inner_text()=='+20 squats'
    unit.fill('2.50')
    reps.fill('5')
    rate.locator('summary').click()
    tips.locator('[name=daily_limit]').fill('15')
    assert total.inner_text() == '+15 squats' and 'daily allowance' in tips.locator('#tip-preview-rate').inner_text()
    tips.locator('[name=daily_limit]').fill('0')
    assert total.inner_text() == '+20 squats'
    tips.locator('[name=per_tip_limit]').fill('18')
    assert total.inner_text() == '+18 squats' and 'Limit applied' in tips.locator('#tip-breakdown').inner_text()
    assert Donations(db).read('11','streamlabs')[1]['squats'] == 2
    with tips.expect_response('**/api/me') as refreshed, tips.expect_response('**/api/donations') as response:
        click(rate,'Save changes')
    assert response.value.ok
    refreshed.value.finished()
    tips.get_by_text('Rule saved.',exact=True).wait_for()
    tips.reload(wait_until='domcontentloaded')
    total.get_by_text('+10 squats').wait_for()
    assert (unit.input_value(),reps.input_value()) == ('2.50','5')
    assert 'saved rules' in tips.locator('#tip-preview-rate').inner_text()
    tips.locator('#tip-value').fill('7.49')
    assert total.inner_text() == '+10 squats'
    tips.locator('#tip-value').fill('7.50')
    assert total.inner_text() == '+15 squats'
    assert db.profile('11')['owed']==before
    # Link a fake credential inside this temporary Store. No donation workers run here.
    repo=Donations(db)
    repo.save('11','streamlabs',dict(enabled=False,unit='2.50',squats=5,currency='USD',token='local',
                                      channel='',clear_token=False))
    tips.reload(wait_until='domcontentloaded')
    tips.locator('[data-account-nav="reward-rules"]').click()
    tips.locator('#streamlabsEnabledStatus[data-state=inactive]').wait_for()
    tips.go_back(wait_until='commit')
    tips.wait_for_function("document.title === 'Exerfries · Donations'")
    tips.once('dialog',lambda d:d.dismiss())
    click(tips,'Enable tips')
    assert not repo.public('11')['streamlabs']['enabled']
    tips.once('dialog',lambda d:d.accept())
    click(tips,'Enable tips')
    click(tips,'Pause tips')
    tips.get_by_text('Tips paused.',exact=True).wait_for()
    assert not repo.public('11')['streamlabs']['enabled']
    tips.once('dialog',lambda d:d.accept())
    click(tips,'Enable tips')
    tips.get_by_text('Tips enabled.',exact=True).wait_for()
    assert repo.public('11')['streamlabs']['enabled']
    reps.fill('4')
    if out:
        tips.locator('#donation-integrations').screenshot(path=out/'tip-draft.png')
    with tips.expect_response('**/api/me') as refreshed, tips.expect_response('**/api/donations') as response:
        click(rate,'Save changes')
    assert response.value.ok
    refreshed.value.finished()
    tips.get_by_text('Rule saved.',exact=True).wait_for()
    assert repo.public('11')['streamlabs']['enabled']
    assert db.profile('11')['owed']==before
    tips.locator('#tip-value').fill('50')
    assert total.inner_text()=='+18 squats' and 'Limit applied' in tips.locator('#tip-breakdown').inner_text()
    tips.locator('[data-account-nav="reward-rules"]').click()
    assert tips.locator('#streamlabsUnit').input_value() == '2.50'
    assert tips.locator('#streamlabsReps').input_value() == '4'
    tips.locator('#previewKind').select_option('streamlabs')
    tips.locator('#previewQuantity').fill('10.75')
    assert tips.locator('#previewTotal').inner_text()=='+16 squats'
    tips.close()
    page.reload(wait_until='domcontentloaded')
    page.locator('.studio-grid').wait_for()
    click(nav,'Add event rules')
    click(nav.locator('.st-add'),'Streamlabs donations')
    sim.get_by_label('Tip amount').fill('10.75')
    click(sim,'Run test')
    video(page,'lift-off')
    assert '+16' in page.locator('.dream-caption').inner_text()
    # The original tip selects the animation even when the credited count is capped.
    sim.get_by_label('Tip amount').fill('50')
    sim.get_by_text('50+ · Golden Kitten',exact=True).wait_for()
    click(sim,'Run test')
    video(page,'golden-kitten-donation')
    assert '+18 squats' in page.locator('.dream-caption').inner_text()
    apply()
    page.close()
    history = context.new_page()
    ranking = context.new_page()
    history.goto(origin+'/history',wait_until='domcontentloaded')
    ranking.goto(origin+'/leaderboard',wait_until='domcontentloaded')
    history.get_by_role('searchbox',name='Find a viewer').fill('Local')
    ranking.get_by_role('searchbox',name='Search supporters').fill('Local')
    history.get_by_text('No events found.',exact=True).wait_for()
    ranking.get_by_text('No matching supporters.',exact=True).wait_for()
    for reader in readers:
        reader.wait_for_function("()=>document.querySelector('.cloud-debt')")
    assert db.profile('11')['owed']==before
    worker=TenantSupport(repo,'11','streamlabs',*repo.read('11','streamlabs'))
    for attempt in range(2):
        worker.streamlabs(dict(type='donation',message=[dict(id='one',name='LocalTip',amount='10.75',currency='USD')]))
    for reader in readers:
        video(reader,'lift-off')
        caption=reader.locator('.dream-caption').inner_text()
        assert all(s in caption for s in ['LocalTip','10.75 USD','+16']),caption
    assert db.profile('11')['owed']==before+16
    first = history.locator('.event-row').filter(has_text='LocalTip')
    first.locator('.event-action').click()
    ranking.locator('.ranking-entry').filter(has_text='LocalTip').wait_for()
    worker.streamlabs(dict(type='donation',message=[dict(id='two',name='LocalGold',amount='50',currency='USD')]))
    for reader in readers:
        video(reader,'golden-kitten-donation')
        caption=reader.locator('.dream-caption').inner_text()
        assert all(s in caption for s in ['LocalGold','50 USD','+18 squats']),caption
    assert db.profile('11')['owed']==before+16+18
    for tab,selector in [(history,'.event-row'),(ranking,'.ranking-entry')]:
        row = tab.locator(selector).filter(has_text='LocalGold')
        row.wait_for()
        assert '+18' in row.inner_text() and tab.locator(selector).count()==2
        assert tab.get_by_role('searchbox').input_value()=='Local'
    assert first.locator('.event-action').get_attribute('aria-expanded')=='true'
    print('Automatic History and streamer leaderboard updates preserved filters and expanded details')
    print('Donations settings, cap, local preview, deduplication and two overlay readers passed')
    assert not errors,errors
    for tab in context.pages:
        tab.close()
    check_reward_editors(context, origin, db)
    browser.close()
    http.shutdown()
