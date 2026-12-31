# Guest entry and sign-in regression map

Baseline at aaf50357 plus the existing local Duo and Play changes. The isolated baseline passed 166 frontend, 29 lab, 5 donation, 25 JavaScript and 435 Python cases (one skipped within Python). Vite production build passed. No lint or typecheck command is declared in frontend/package.json.

| Capability | Previous entry | New entry or retained route | Verification |
| --- | --- | --- | --- |
| Marketing and local reward demo | / | / and How it works | test_cloud, guest browser |
| Discover and visit | /viewer | Find a streamer, /viewer and channel invitations | guest browser, viewer navigation |
| Practice, wallet, exchange, challenge | viewer Play | Play, contextual Twitch login and review, Revenge | play service, server_play, guest browser |
| Support, tips, animation previews | viewer Support | same, plus public preview when shared | viewer navigation, donations |
| Rankings, Activity, QR links | shared board, dashboard | same, permission-gated viewer links | leaderboard suites |
| Basic Twitch sign-in | /viewer/login, /auth/twitch | same plus scoped return context | cloud and guest login tests |
| Setup and existing hosts | / | Connect with Twitch, setup or original dashboard | guest browser |
| Live control, counter, pairing, Revenge | dashboard, camera, Streamlabs | unchanged | cloud, camera, duo |
| Events, rewards, donations, privacy, access | dashboard settings | same via account menu | cloud and integrations |
| Studio, alerts, overlay and SSE | Streamlabs and existing browser sources | unchanged | studio and stream tests |
| History, recap and year | History | unchanged | history and recap tests |

## Local validation and boundaries

The ZIP ran separately on loopback. Only presentation assets and design patterns were carried across. The production app uses existing OAuth, session roles, the channel configuration, Play service and real account onboarding state. The fixture in tests/manual/cloud_preview.py is for loopback only. It creates a temporary database and supplies test identities without calling Twitch. The support link is external. Do not use it for a test payment.

- Discovery searches the one explicitly configured community (CLOUD_COMMUNITY_OWNER_ID), never the private account table. /play/<channel> and /viewer?channel=<channel>#play open that community. There is no new multi-tenant public directory. A missing community or another channel name does not fall back to submitting to the configured channel.
- CLOUD_VIEWER_SHARE_BOARD, active sharing and Activity consent still apply. CLOUD_VIEWER_SHARE_RULES defaults off. Turning it on exposes base rates only, with tip conversion and limits gated by the exact matching CLOUD_VIEWER_TIP_URL and active settings. The preview catalog excludes wallet balances, personal history and host controls.
- Play remains restricted to the existing local development flag. The owner cannot spend as a viewer of their own channel. Viewer and broadcaster sessions remain distinct. Entering a role can require another Twitch authorization. Ordinary viewer login requests no optional broadcaster scopes.
- The three guest exercises are paced demos. They never read the camera or save exercise results. Verified counting after login still supports the existing squat detector only. No attempt was made to credit other exercises.
- Build frontend first. The legacy unbuilt viewer fallback does not provide all React panels.

### Regression coverage

| Checklist | Evidence | Result and limit |
| --- | --- | --- |
| P0 public browsing, private resources, revoked links | guest_login.py, server_play.py, test_cloud.py, test_viewer_navigation.py | Public channel and allowlisted catalog, inaccessible private endpoints, invalid invitation and sharing controls checked locally |
| P0 practice and marketing | guest_login.py | All three moves, pause, resume, finish or exit, sample overlay and actual local video playback. No camera or game writes |
| P0 sign-in and cancellation | test_cloud.py, guest_login.py | Parallel state cookies, mismatched binding, failures, cancelled and successful callbacks, channel, tab, exercise, earn and Support returns. Provider was stubbed |
| P0 redemption | guest.test.js, test_play_service.py, server_play.py, guest_login.py | Stale round, changed price, missing reward, limit, insufficient funds, race and retry. Five coins still available at review. One explicit confirmation spent five and added one Play squat. Refresh left the streamer balance untouched |
| P0 round and energy | guest.test.js, test_play_service.py, duo.py, guest_login.py | Joining requires confirmation, ended and paused rounds blocked. Covered volunteer, expiry, reflection, cooldown and refund paths locally |
| P0 accounts and invitations | guest_login.py, test_cloud.py, server_play.py | New setup, later, existing host deep link, two viewers, another tab changing identity, logout and browser back. Physical QR scan not run |
| P0 old links and callbacks | cloud tests, leaderboard_mascots.py, studio.py | Prior callback, leaderboard, Activity and browser source routes retained |
| P1 Live control, counting and pairing | duo.py, test_cloud_counter.py, companion and counter suites | Focus, 100 reps, lifecycle and local counter logic tested. No physical camera, Windows pairing or streaming |
| P1 Play | server_play.py, play tests | Snapshot recovery, rules, authorization, repeated submission, separate balances |
| P1 Twitch, tips, rewards, SSE | cloud and integration suites, studio.py | Local event handling, limits, duplicate suppression and overlay readers. No live provider calls |
| P1 Overlay Studio | studio.py, frontend tests | Layouts, animation auditions, bindings, preview, saved rules, manual playback and update flow. Real Streamlabs desktop not tested |
| P1 leaderboard, history, recap | leaderboard_mascots.py, duo.py, studio.py, cloud and JS suites | Public and host banner, shared activity, filters, update and history logic. No manual recheck of every export or year |
| P1 account and access | cloud, frontend, guest_login.py | Sessions, registration, consent, access levels and privileged routes. No real account audit |
| P1 responsive and failures | guest_login.py, duo.py | Chrome at 320, 390, 720, 768, 1024 and 1440 CSS px, CSS zoom 200%, long name, focus after Escape, unavailable channel, empty search and retry. Other engines and physical phones untested |

### Commands and results

Run from the worktree with project dependencies available. The local suite completed 666 passing tests and one Windows skip. The emergency bandwidth HTTP test previously hit WinError 10053 once, passed three isolated repeats and passed the full rerun. No assertions relaxed.

```powershell
npm.cmd --prefix frontend test                                          # 168
node --test frontend/play-lab/*.test.js                                # 29
python -B -m unittest discover -s frontend/play-lab -p test_donation_lab.py # 5
node --experimental-vm-modules --test tests/javascript/*.mjs tests/javascript/*.cjs # 25
npm.cmd --prefix frontend run build                                    # passed
python -B -m unittest discover -v -s tests/python                        # 439 passed, one POSIX permission test skipped
python -B tests/browser/guest_login.py
python -B tests/browser/server_play.py
python -B tests/browser/duo.py                                         # requires local Play lab and cloud fixtures
python -B tests/manual/leaderboard_mascots.py                           # requires cloud fixture
python -B tests/browser/studio.py
git diff --check
```

### Rollback

Local artifacts are under .test-data/welcome and are excluded from version control. Preserve any later edits first. Compare current files with after.sha256, then restore only the changed pre-existing files from rollback.zip, move the paths in new-files.txt outside the worktree and rebuild with npm.cmd --prefix frontend run build. Do not reset the working tree. The previous app can ignore the nullable oauth_states.return_view column. Leave it in place. Restart the local process and start a new sign-in after an in-flight login expires. No account or ledger rollback is required.

## File manifest

### Edited (31)

- `frontend/src/console/AutoCount.jsx`
- `frontend/src/console/CloudConsole.jsx`
- `frontend/src/console/ConsoleTopbar.jsx`
- `frontend/src/console/useCloudConsole.js`
- `frontend/src/duo/ServerPlay.jsx`
- `frontend/src/duo/usePlay.js`
- `frontend/src/viewer/ViewerView.jsx`
- `frontend/src/viewer/controller.js`
- `squat_capture/cloud/account_repository.py`
- `squat_capture/cloud/asset_routes.py`
- `squat_capture/cloud/http_handler.py`
- `squat_capture/cloud/play_routes.py`
- `squat_capture/cloud/play_service.py`
- `squat_capture/cloud/read_routes.py`
- `squat_capture/cloud/schema.py`
- `squat_capture/cloud/server.py`
- `squat_capture/cloud/settings.py`
- `squat_capture/cloud/store.py`
- `squat_capture/cloud/viewer_navigation.py`
- `squat_capture/cloud/viewer_routes.py`
- `static/cloud/home.html`
- `static/cloud/live-control.css`
- `static/cloud/play.css`
- `static/cloud/resourceProvider/home.json`
- `static/cloud/viewer.html`
- `static/cloud/viewer.js`
- `tests/javascript/test_react_viewer.mjs`
- `tests/manual/cloud_preview.py`
- `tests/python/test_cloud.py`
- `tests/python/test_play_service.py`
- `tests/python/test_viewer_navigation.py`

### Added (16)

- `docs/guest-login.md`
- `frontend/src/console/ChannelWelcome.jsx`
- `frontend/src/viewer/GuestPlay.jsx`
- `frontend/src/viewer/entry.js`
- `frontend/tests/guest.test.js`
- `squat_capture/cloud/login_view.py`
- `static/cloud/arms.svg`
- `static/cloud/guest.css`
- `static/cloud/march.svg`
- `static/cloud/welcome-coin.svg`
- `static/cloud/welcome-devil.webp`
- `static/cloud/welcome-sky.webp`
- `static/cloud/welcome-still.webp`
- `static/cloud/welcome.css`
- `static/cloud/welcome.js`
- `tests/browser/guest_login.py`
