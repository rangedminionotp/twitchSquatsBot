# Project map

## Current folders

- `squat_capture/`: local Python package. `__main__.py` calls the server entry point.
- `static/control/`, `static/capture/`, `static/overlay/`: local browser surfaces.
- `tests/python/`: backend, storage and HTTP/static-resource regression tests.
- `tests/javascript/`: readiness and camera outbox regression tests.
- `scripts/`: Windows and WSL launchers, which resolve the project root.
- `examples/`: the standalone Channel Points matching example.
- `docs/`: developer documentation. See [FRONTEND.md](FRONTEND.md).
- `README.md`, `README.zh-CN.md`, `requirements.txt`: root-level setup and dependency files.

## Hosted app and Windows counter

- `deploy/cloud/Render.Dockerfile` builds the React frontend and packages the hosted app. `squat_capture/cloud/server.py` wires HTTP routes, repositories and workers.
- `squat_capture/cloud/read_routes.py` dispatches reads. `account_snapshot.py`, `public_board_routes.py` and `asset_routes.py` handle private data, shared rankings and allowlisted assets respectively.
- `squat_capture/cloud/overlay_repository.py` owns the read transaction. `overlay_signals.py` projects receipts and confirmed set completions. `overlay_stream.py` sends snapshots and heartbeats.
- `static/cloud/rewardDraft.mjs` shares reward conversion, validation and save payloads across React and the unbuilt fallback.
- `frontend/src/console/` and `frontend/src/features/` implement dashboard flows. `static/cloud/` still supplies templates, styles, shared modules and legacy controls.
- `frontend/src/studio/` edits templates. `frontend/src/overlay/` renders live output. Both consume the [Studio definitions](overlay-studio.md).
- `squat_capture/cloud/donation_workers.py` manages provider connections. `donations.py` owns encrypted settings and the atomic receipt transaction. `debt_rules.py` owns conversion rules.
- `squat_capture/cloud/event_settlement.py` decides quota, pairing and batch effects without I/O. `event_repository.py` applies them in one transaction. `activity_records.py` records the settled amounts and rate snapshot.
- `scripts/streamlabs_counter/` runs on the streamer's computer. Camera input and pairing are separate from cloud event listeners.

See the [architecture review](ARCHITECTURE_DEBT.md) for boundaries and remaining work.

In the cloud app, `community.py` owns the Viewer contribution
ledger, daily caps, speed flags and moderation; `viewer-core.mjs` owns personal
calibration and the local rep state machine. See [VIEWER_COMMUNITY.md](VIEWER_COMMUNITY.md).

## Local backend responsibilities

- `twitch_eventsub_listener.py`: HTTP server, JSON APIs, event handling and challenge coordination.
- `twitch_eventsub_websocket.py`: Twitch authorization, EventSub and stream-session monitoring.
- `support_events.py`: support-event rules and Streamlabs / StreamElements connections.
- `camera_overlay.py`: camera ownership, heartbeats and bounded telemetry.
- `control_panel.py`: page loading, public asset allowlist and legacy refresh-template rendering.
- `app_config.py`: local configuration.
- `app_stats.py`: persistent counters, queue and stream sessions.
- `script.py`: optional Riot checks.
- `startup_check.py`: dependency and data-directory checks.

All modules above are in `squat_capture/`. Their names were retained to keep this
a relocation, not a simultaneous business-logic rewrite.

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
the configured data directory, not in the Python package. The next architectural
step is extracting API routing and challenge services from the listener.
