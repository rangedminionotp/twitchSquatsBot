"""Local-only rehearsal. No production paths, secrets, external workers or network integrations."""
import json
import sys
import tempfile
import threading
import time
from dataclasses import replace
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT))
from cryptography.fernet import Fernet
from squat_capture.shared.web import control_panel
from squat_capture.cloud import server
from squat_capture.cloud.rewards.settlement.seasonal import ROLLOVER, Seasonal
from squat_capture.cloud.overlay.studio.overlay_design import DEFAULT_THEME


def preview(port=18127):
    origin = f'http://127.0.0.1:{port}'
    server.REACT_ENTRY = control_panel.REACT_ENTRY = ROOT/'frontend/dist/app.js'
    if not server.REACT_ENTRY.is_file():
        raise RuntimeError('Build the frontend before previewing.')
    directory = tempfile.TemporaryDirectory()
    key = Fernet.generate_key()
    store = server.Store(Path(directory.name)/'rehearsal.sqlite3',key)
    settings = server.Settings(origin,'local','local',key.decode(),str(store.path),
                               development=True,port=port,open_beta=True)
    boards = server.LeaderboardRepository(store.connection)
    studio = server.OverlayStudio(store.connection,store.overlays)
    sessions = {}
    lock = threading.Lock()

    def prepare(amount, volume):
        uid = str(1000000000 + len(sessions))
        login = 'rehearsal_cat'
        sessions[uid] = store.login(dict(user_id=uid,login=login),{})
        store.finish_onboarding(uid)
        store.set_owed(uid,amount)
        studio.save(uid,dict(DEFAULT_THEME,cat='lift',subVolume=volume,alertSounds=volume>0))
        token = store.rotate_overlay(uid)
        boards.share_link(uid,'create')
        board = boards.share_link(uid,'enable_activity')['path']
        e = replace(ROLLOVER,user=uid,login=login)
        deadline = time.monotonic()+5
        job = Seasonal(store,e,lambda: e.midnight+timedelta(seconds=time.monotonic()-deadline))
        job.check()
        store.seasonal = job
        job.start()
        return dict(uid=uid,overlay='/overlay/'+token,board=board+'?type=activity&period=all',
                    seconds=max(0,deadline-time.monotonic()))

    class Local(server.make_handler(settings,store,None)):
        def log_message(self,*args):
            pass

        def cookie(self,name):
            return sessions.get(super().cookie('rehearsal'), '') if name=='sc_session' else ''

        def send_header(self,name,value):
            if name=='X-Frame-Options':
                value='SAMEORIGIN'
            if name=='Content-Security-Policy':
                value=value.replace("frame-ancestors 'none'", "frame-ancestors 'self'; frame-src 'self'")
                value=value.replace("https://static-cdn.jtvnw.net","")
            super().send_header(name,value)

        def do_GET(self):
            if self.headers.get('Host')!=urlsplit(origin).netloc:
                return self.reply(400)
            path=urlsplit(self.path).path
            files={'/':('index.html','text/html'),'/demo.css':('demo.css','text/css'),
                   '/demo.js':('demo.js','text/javascript')}
            if path in files:
                name,mime=files[path]
                return self.reply(200,Path(__file__).with_name(name).read_bytes(),mime+'; charset=utf-8')
            if path=='/result':
                job=store.seasonal
                if not job:
                    return self.reply(404)
                with store.connection() as db:
                    row=db.execute("""SELECT status,owed FROM seasonal_events s JOIN users u ON u.id=s.user_id
                                      WHERE event_id=? AND user_id=?""",(job.event.key,job.event.user)).fetchone()
                report=server.ActivityHistory(server.ActivityQueries(store.connection),None).page(
                    job.event.user,'','','all',None)
                return self.reply(200,dict(row,entries=[r for r in report['entries'] if r['details'].get('system')]))
            if path.startswith(('/assets/','/static/','/api/overlay/','/overlay/','/leaderboard/','/api/leaderboard/')) or path in (
                    '/history','/api/me','/api/me/events','/leaderboard','/dashboard/history'):
                return super().do_GET()
            return self.reply(404)

        def do_POST(self):
            if self.headers.get('Host')!=urlsplit(origin).netloc or self.headers.get('Origin')!=origin:
                return self.reply(403)
            if self.path=='/simulate':
                if not 0 < int(self.headers.get('Content-Length',0)) < 128:
                    return self.reply(400)
                data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                amount,volume=data.get('owed'),data.get('volume')
                if type(amount)!=int or not 0<=amount<=999999 or type(volume)!=int or not 0<=volume<=100:
                    return self.reply(400)
                with lock:
                    if store.seasonal and store.seasonal.thread.is_alive():
                        return self.reply(409)
                    result=prepare(amount,volume)
                return self.reply(200,result,headers=[self.cookie_header('rehearsal',result['uid'],3600)])
            if self.path in ('/api/studio/activity','/api/studio/leaderboard','/api/studio/notifications'):
                return super().do_POST()
            return self.reply(403)

    with server.ThreadingHTTPServer(('127.0.0.1',port),Local) as http:
        print(origin,flush=True)
        try:
            http.serve_forever()
        finally:
            if store.seasonal:
                store.seasonal.stop()
            directory.cleanup()


if __name__=='__main__':
    preview()
