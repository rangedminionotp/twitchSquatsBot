"""Offline leaderboard regression after npm run build. Requires Playwright and Chrome."""
import tempfile
from http.server import BaseHTTPRequestHandler
import threading
from pathlib import Path
from unittest.mock import Mock

from cryptography.fernet import Fernet
from playwright.sync_api import sync_playwright

from squat_capture.cloud import server
from squat_capture.cloud.reports.leaderboard.leaderboard_repository import LeaderboardRepository
from squat_capture.cloud.store import Store


def verify(browser, origin, path, login, width, mode):
    context = browser.new_context(viewport={"width": width, "height": 860},
                                  reduced_motion="reduce" if mode == "reduced" else "no-preference")
    if login:
        context.add_cookies([dict(name="sc_session", value=login, url=origin)])
    requested = []
    errors = []

    def route(r):
        url = r.request.url
        if not url.startswith(origin + "/"):
            return r.abort()
        if "/assets/Exerfries-Squat-Inspector" in url:
            requested.append(url.split("/")[-1])
            if mode == "missing" or (mode == "paused" and not url.endswith("-still.gif")):
                return r.fulfill(status=503, headers={"X-Exerfries-Paused": "1"}, body="Paused")
        r.continue_()

    context.route("**/*", route)
    page = context.new_page()
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.set_default_timeout(5000)
    direct = mode == "reduced" or width == 390
    page.goto(origin + path + ("?type=activity" if direct else ""), wait_until="domcontentloaded")
    tabs = page.locator(".ranking-metrics")
    active = page.locator('.ranking-art[data-active="true"] img')

    def expect(fragment):
        page.wait_for_function("""part => {
          const img = document.querySelector('.ranking-art[data-active="true"] img');
          return img && img.complete && img.naturalWidth && img.currentSrc.includes(part)
            && +getComputedStyle(img.parentElement).opacity === 1;
        }""", arg=fragment)

    if not direct:
        expect("ranking-trophy")
        tabs.get_by_text("Activity", exact=True).click()
    if mode == "missing":
        page.wait_for_function("""() => !document.querySelector('.ranking-art[data-active="true"]')""")
        assert len(requested) == 2, requested
    else:
        inspector = "Inspector.webp" if mode == "normal" else "Inspector-still.gif"
        expect(inspector)
        original = active.element_handle()
        page.get_by_role("searchbox").fill("query")
        page.wait_for_function("() => location.search.includes('query')")
        assert original.evaluate("img=>img.isConnected")
        tabs.get_by_text("Top Feeders", exact=True).click()
        expect("ranking-feeder")
        tabs.get_by_text("Top Challengers", exact=True).click()
        expect("ranking-trophy")
        tabs.get_by_text("Activity", exact=True).click()
        expect(inspector)
        assert original.evaluate("img=>img.isConnected")
        assert len(requested) == (2 if mode == "paused" else 1), requested
        assert not any(name.endswith("Inspector.gif") for name in requested)
    assert not errors, errors
    print("PASS", "dashboard" if login else "public", width, mode, requested, flush=True)
    context.close()


def run():
    if not server.REACT_ENTRY.is_file():
        raise RuntimeError("Build frontend first")
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
        key = Fernet.generate_key()
        store = Store(Path(tmp)/"test.sqlite", key)
        login = store.login({"user_id":"11","login":"local"}, {"access_token":"offline"})
        boards = LeaderboardRepository(store.connection)
        public = boards.share_link("11", "create")["path"]
        boards.share_link("11", "enable_activity")
        with server.ThreadingHTTPServer(("127.0.0.1", 0), BaseHTTPRequestHandler) as http:
            origin = "http://127.0.0.1:" + str(http.server_port)
            config = server.Settings(origin,"local","local",key.decode(),str(store.path),
                                     development=True,community_owner_id="11")
            http.RequestHandlerClass = server.make_handler(config,store,Mock())
            threading.Thread(target=http.serve_forever, daemon=True).start()
            try:
                browser = p.chromium.launch(channel="chrome", headless=True, args=["--mute-audio"])
                for path,auth in [(public,None),("/leaderboard",login)]:
                    for width,mode in [(1440,"paused"), (390,"paused"), (1024,"normal"),
                                       (390,"reduced"), (1440,"missing")]:
                        verify(browser, origin, path, auth, width, mode)
                browser.close()
            finally:
                http.shutdown()


if __name__ == "__main__":
    run()
