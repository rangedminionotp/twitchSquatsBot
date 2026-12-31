"""Run against a fresh local cloud fixture. No real sign-in, camera, workers or network."""
import os
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright, expect


out = Path('.test-data/duo-server/screens')
out.mkdir(parents=True,exist_ok=True)
with socket.socket() as sock:
    sock.bind(('127.0.0.1',0))
    port = sock.getsockname()[1]
origin = f'http://127.0.0.1:{port}'
play = '/api/community/play'


def layout(page, name):
    for width in (1440,1024,768,390,320,720):
        page.set_viewport_size({'width':width,'height':900})
        page.evaluate('document.fonts.ready')
        assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.server-play button, .server-play .panel')].every(e=>
              e.getBoundingClientRect().right<=innerWidth+1 && e.scrollWidth<=e.clientWidth+1)"""), (name,width)
        if width in (1440,390):
            page.screenshot(path=out/f'{name}-{width}.png',full_page=True)


    page.set_viewport_size({'width':1440,'height':960})
    page.evaluate("document.body.style.zoom='2'")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (name,'zoom')
    page.evaluate("document.body.style.zoom=''")


def exercise(browser):
    errors = []
    def new(path):
        ctx = browser.new_context()
        ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
        ctx.on('page',lambda page:page.on('pageerror',lambda e:errors.append(str(e))))
        ctx.set_default_timeout(13000)
        page = ctx.new_page()
        page.goto(origin+path,wait_until='domcontentloaded')
        return page

    def click(page,name):
        page.get_by_role('button',name=name,exact=True).click()

    def get(page,path=play):
        response=page.request.get(origin+path)
        assert response.ok, (response.status,path)
        return response.json()

    def post(page,path,body,code=200,csrf=None):
        token = get(page)['csrf'] if csrf is None else csrf
        response=page.request.post(origin+path,data=body,headers={'Origin':origin,'X-CSRF-Token':token})
        assert response.status==code,(response.status,path,response.text()[:100])
        return response.json()

    host = new('/preview/live#revenge')
    host.locator('.server-play .panel').first.wait_for()
    initial = get(host,'/api/me')['user']
    assert host.request.get(origin+play).ok
    viewer = new('/preview/viewer')
    other = new('/preview/second')
    outsider = new('/viewer')
    assert outsider.request.get(origin+play).status==401
    outsider.locator('.duo-viewer .login-panel').wait_for()
    assert not outsider.locator('.server-play').count()
    params = dict(request_id='request',round_id=1,action='pause',subject='')
    post(viewer,play,params,403)
    post(viewer,play,params,403,csrf='wrong')
    post(viewer,play,dict(params,price=0),400)
    post(host,play,dict(params,action='join'),403)
    click(viewer,'Join this round')
    viewer.get_by_text('Leave round',exact=True).wait_for()
    host.get_by_text('@LocalViewer',exact=True).wait_for()
    assert not get(other)['joined']
    layout(host,'host')
    click(host,'Challenge')
    viewer.get_by_text('Accept',exact=True).wait_for()
    invite = get(viewer)['invite']
    assert not get(other)['invite']
    post(other,play,dict(params,action='reflect',subject=invite['id']),409)
    layout(viewer,'invited')
    click(viewer,'Accept')
    viewer.get_by_text('Revenge Mode · 0 / 5').wait_for()
    # Set up an isolated calibrated run, then close with five pending reps.
    run = post(viewer,'/api/viewer/start',{})['run']
    post(viewer,'/api/viewer/calibrate',dict(run_id=run['id'],standing_angle=165,squat_angle=95,duration_ms=3000))
    early = post(viewer,'/api/viewer/progress',dict(run_id=run['id'],sequence=1,count=20,elapsed_ms=20000),409)
    assert early['code']=='retry_progress'
    scope = get(viewer,'/api/viewer')['progress_scope']
    viewer.evaluate("""({id,scope,invite_id})=>{
      for(let n=1;n<=5;n++) localStorage.setItem('exerfries.viewer.progress.v1:'+scope+':'+id+':'+n,
          JSON.stringify({run_id:id,invite_id,sequence:n,count:n,elapsed_ms:n*1000}));
    }""",dict(id=run['id'],scope=scope,invite_id=invite['id']))
    ctx=viewer.context
    viewer.close()
    time.sleep(3)
    viewer=ctx.new_page()
    viewer.goto(origin+'/viewer')
    viewer.get_by_text('Saved reps confirmed. Start the camera to continue.').wait_for()
    viewer.get_by_text('5 / 30',exact=True).wait_for()
    assert not viewer.evaluate("document.querySelector('video').srcObject || Object.keys(localStorage).some(k=>k.startsWith('exerfries.viewer.progress.'))")
    assert get(viewer)['invite']['status']=='cleared' and get(other)['coins']==0
    assert get(host)['roster'][0]['progress']==5
    viewer.reload()
    expect(viewer.locator('.rep-orb strong').first).to_have_text('5')
    assert get(viewer)['coins']==5
    layout(viewer,'wallet')
    expect(viewer.locator('dialog[open]')).to_have_count(0)
    def lost(route):
        if route.request.method!='POST':
            return route.continue_()
        response=route.fetch()
        assert response.ok
        route.abort()
    viewer.route('**/api/community/play',lost)
    viewer.locator('.shop button').first.click()
    assert get(viewer)['coins']==5
    click(viewer,'Confirm redemption')
    viewer.get_by_text('Retry action',exact=True).wait_for()
    viewer.unroute('**/api/community/play',lost)
    click(viewer,'Retry action')
    viewer.get_by_text('Redeemed · +1 Play squat',exact=True).wait_for()
    click(viewer,'History')
    viewer.get_by_text('Wallet history',exact=True).wait_for()
    assert get(viewer)['coins']==0 and get(host)['balance']==1
    assert len(get(viewer)['history']['entries'])==6
    click(host,'Pause Play')
    host.get_by_text('Resume Play',exact=True).wait_for()
    host.locator('a[href="#squats"]').click()
    host.locator('.dashboard-grid').first.wait_for()
    host.locator('a[href="#revenge"]').click()
    host.get_by_text('Resume Play',exact=True).wait_for()
    assert initial==get(host,'/api/me')['user']
    assert not errors,errors
    print('PASS local owner, two viewers, guest, CSRF, permissions, recovery, invite, redemption retry, layout, debt isolation')


if __name__=='__main__':
    with (out.parent/'fixture.log').open('w') as log:
        server=subprocess.Popen([sys.executable,'-B','tests/manual/cloud_preview.py'],
            env=dict(os.environ,DUO_CLOUD_PORT=str(port),DUO_LOCAL_PLAY='1'),stdout=log,stderr=log)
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
