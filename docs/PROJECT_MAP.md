# Project map

## Current folders

- `squat_capture/`: Python backend. `python -m squat_capture` starts the local server and `python -m squat_capture.cloud` starts the hosted service.
- `static/control/`, `static/capture/`, `static/overlay/`: local browser surfaces.
- `tests/python/`: backend, storage and HTTP/static-resource regression tests.
- `tests/javascript/`: readiness and camera outbox regression tests.
- `scripts/`: Windows and WSL launchers, which resolve the project root.
- `examples/`: the standalone Channel Points matching example.
- `docs/`: developer documentation. See [FRONTEND.md](FRONTEND.md).
- `README.md`, `README.zh-CN.md`, `requirements.txt`: root-level setup and dependency files.

## Backend package map

Paths below are relative to [squat_capture/](../squat_capture/). Package initializers do not start workers. Keep transport, settlement, and reporting separate even when one user action needs all three.

| Parent | Children | Responsibility |
| --- | --- | --- |
| `cloud/web/` | `routes/`, `transport/`, `traffic/` | Map URLs and actions, enforce request and transfer policies, track download budgets |
| `cloud/integrations/` | `twitch/eventsub/`, `twitch/renewals/`, `donations/` | Receive provider events, reconcile subscriptions and manage Streamlabs connections |
| `cloud/rewards/` | `rules/`, `settlement/` | Validate reward configuration and settle events including seasonal penalties |
| `cloud/live/` | `capture/`, `challenges/`, `viewer/` | Pair devices, package the Windows counter, validate reps and handle community activity |
| `cloud/overlay/` | `studio/`, `live/` | Edit and publish designs, read live snapshots and deliver signals |
| `cloud/reports/` | `activity/`, `leaderboard/`, `recap/`, `shared/` | Read settled events and share calendar, identity and receipt helpers |
| `cloud/` | `accounts/`, `auth/`, `storage/` | Registration, sessions, OAuth, tokens, schema and backups |
| `local/` | `camera/`, `game/`, `overlay/`, `state/`, `twitch/`, `web/` | Local runtime only |
| `shared/` | `support/`, `web/`, `paths.py` | Code used by both runtimes, independent of either entry point |

Keep the repositories beside the features that own their data. The cloud [Store](../squat_capture/cloud/store.py) supplies connections and transaction notifications. [server.py](../squat_capture/cloud/server.py) wires those services to the request handlers. Use [the cloud guide](CLOUD.md#adding-a-cloud-feature) when registering new commands.

Existing maintenance commands still work through thin entry points. Import the implementation from its feature package in new code.

| Existing module for `python -m` | Implementation under `squat_capture/` |
| --- | --- |
| `squat_capture.cloud.backup` | `cloud/storage/backup.py` |
| `squat_capture.cloud.backup_job` | `cloud/storage/backup_job.py` |
| `squat_capture.cloud.activity_recovery` | `cloud/reports/activity/activity_recovery.py` |
| `squat_capture.script` | `local/game/script.py` |

## Hosted app and Windows counter

- `deploy/cloud/Render.Dockerfile` builds the React frontend and packages the hosted app. `squat_capture/cloud/server.py` wires HTTP routes, repositories and workers.
- `squat_capture/cloud/web/routes/read_routes.py` dispatches reads. `account_snapshot.py`, `public_board_routes.py` and `asset_routes.py` handle private data, shared rankings and allowlisted assets respectively.
- `squat_capture/cloud/overlay/live/overlay_repository.py` owns the read transaction. `overlay_signals.py` projects receipts and confirmed set completions. `overlay_stream.py` sends snapshots and heartbeats.
- `static/cloud/rewardDraft.mjs` shares reward conversion, validation and save payloads across React and the unbuilt fallback.
- `frontend/src/console/` and `frontend/src/features/` implement dashboard flows. `static/cloud/` still supplies templates, styles, shared modules and legacy controls.
- `frontend/src/studio/` edits templates. `frontend/src/overlay/` renders live output. Both use the [Studio definitions](overlay-studio.md) through `frontend/src/shared/overlay/`. See the [frontend directory map](../frontend/README.md#finding-a-component) for feature folders.
- `squat_capture/cloud/integrations/donations/donation_workers.py` manages provider connections. `donations.py` owns encrypted settings and the atomic receipt transaction. `debt_rules.py` owns conversion rules.
- `squat_capture/cloud/rewards/settlement/event_settlement.py` decides quota, pairing and batch effects without I/O. `event_repository.py` applies them in one transaction. `activity_records.py` records the settled amounts and rate snapshot.
- `scripts/streamlabs_counter/` runs on the streamer's computer. Camera input and pairing are separate from cloud event listeners.

See the [architecture review](ARCHITECTURE_DEBT.md) for boundaries and remaining work.

In the cloud app, `community.py` owns the Viewer contribution
ledger, daily caps, speed flags and moderation; `viewer-core.mjs` owns personal
calibration and the local rep state machine. See [VIEWER_COMMUNITY.md](VIEWER_COMMUNITY.md).

## Local backend responsibilities

- [Local entry point](../squat_capture/twitch_eventsub_listener.py) configures the server, wires local services and dispatches HTTP routes.
- [Twitch](../squat_capture/local/twitch/) separates WebSocket monitoring, webhook verification and redemption routing. Both transports use the same notification handler.
- [Camera](../squat_capture/local/camera/) owns camera status, popup state, queue commands and progress validation. [Game](../squat_capture/local/game/) owns Riot checks and window locking.
- [Overlay](../squat_capture/local/overlay/) owns state, progress updates and presentation. [Web](../squat_capture/local/web/) serializes JSON, HTML and SSE responses.
- [State](../squat_capture/local/state/) persists local settings, counters, the queue and stream sessions.
- [Shared web utilities](../squat_capture/shared/web/) resolve browser assets, templates and signaling. Each runtime owns its signaling instance.
- [Shared support services](../squat_capture/shared/support/) handle provider connections, settings and conversion helpers.

## Local runtime flow

Twitch events enter through EventSub WebSocket (or the optional legacy webhook).
Selected redemptions queue immediate challenges without adding owed; subs, Bits
and donations add future owed without joining the challenge queue. Completing
either a challenge or free capture rep pays down owed once (minimum zero).
Browser pose detection reports reps to the
local API. Persistent stats and queue state feed the control panel and OBS overlay.

Camera frames are processed in the browser. Static route configuration contains
no credentials. Existing browser/OBS URLs and local data locations are unchanged.

## Running and testing

Run these from the repository root:

```sh
bash scripts/start_wsl.sh
# Windows PowerShell: .\scripts\start_windows.ps1
# With dependencies already installed:
python -m squat_capture
python -m unittest discover -s tests/python -q
node tests/javascript/test_control_state.mjs
node tests/javascript/test_camera_outbox.cjs
```

The launchers keep using the root `.venv`. Personal settings/counters remain in
the configured data directory, not in the Python package.
