# React migration

## Finding a component

Start with the feature, then look for the part of the screen. For example,
the camera panel lives in [console/live/camera](src/console/live/camera/).
The parent [ConsoleView](src/console/live/ConsoleView.jsx) composes the panel
with the current set, queue and rewards.

Each React component has a matching PascalCase JSX file. The two entry files
`src/main.jsx` and `src/dev.jsx` mount the application and load development styles.
Import components directly from their files. Keep shared hooks and data in JS
modules so child components never have to import a parent page.

| Area under `src/` | Responsibility |
| --- | --- |
| [console](src/console/) | Dashboard shell, cloud session, account, navigation, setup, Windows counter and local console |
| [console/live](src/console/live/) | Camera, sets, mascot, rewards, support and challenges |
| [console/history](src/console/history/) | Feed, filters, subscription checks, recap, wrapped reports and image export |
| [console/leaderboard](src/console/leaderboard/) | Dashboard and public pages, banner, rankings, activity, filters and sharing |
| [console/shared](src/console/shared/) | Pagination, report helpers and controls shared by dashboard features |
| [studio](src/studio/) | Editor, alerts, navigation, fields, rules, document model, preview and publication |
| [overlay](src/overlay/) | Browser Source output, broadcast cat, feed, layers, effects and supporters |
| [shared/overlay](src/shared/overlay/) | Catalog, theme data, validation and playback logic used by the editor and renderer |
| [features/rewardRules](src/features/rewardRules/) | Shared reward calculations, editing hooks, form fields and preview |
| [viewer](src/viewer/), [legal](src/legal/) | Viewer and public information pages |
| [resourceProvider](src/resourceProvider/) | Display copy grouped by console, overlay and pages |

Keep a component, its hook and its helpers together in the smallest feature
folder that uses them. Move code to a shared folder when a second area needs
it. Studio previews use the overlay renderer. The live overlay should be able
to run without importing the editor or dashboard.

Pages own state that must survive conditional rendering. For example, `ConsoleView`
keeps `useCurrentSet` mounted when a demo replaces the set card. Both leaderboard
routes share `useLeaderboard` for queries, cancellation and updates. The overlay
keeps the animation queue in `useOverlayEvents` while `OverlayAlert` renders the
active clip. Run `npm test` in this directory to check component boundaries and
static import cycles alongside the feature tests.

## Local development with hot reload

Run from the repository root. Start the Python server once in WSL with `bash scripts/start_wsl.sh`, or keep an already running server. In a separate Windows terminal:

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Install dependencies once with `ci`. Use the Vite address printed in the terminal, normally `http://127.0.0.1:5173/control/react`. React and shared CSS edits update automatically. The dev server forwards local API calls, legacy camera pages and their assets to Python on port 8080. Open the camera from the React preview so it shares the same browser origin for mascot motion updates. Edits to Python still require restarting Python.

If Python uses another port, set `SQUAT_DEV_BACKEND` before starting Vite. For example, PowerShell uses `$env:SQUAT_DEV_BACKEND = 'http://127.0.0.1:8092'`.

## Build for Python-served pages

For the local OBS Browser Source, `/overlay` keeps the top three visible. Use `/overlay?leaderboard=auto` to show rankings during a challenge or support alert, or `/overlay?leaderboard=off` to hide rankings. The source background is transparent. Build once after changing the React overlay and restart Python when upgrading to the new broadcast endpoint.

```sh
npm --prefix frontend run build
npm --prefix frontend test
```

Start the existing Python app. `/control/react` previews Live control, Setup, Rewards, Integrations, Activity, and Settings against the same local data. `/control` still provides the legacy dashboard while feature parity and real-device checks are in progress.

With a build present, the original local OBS URLs, cloud token-based overlay, and cloud `/viewer`, `/privacy` and `/rules` use React. The refresh and chroma-key overlays retain their server-rendered snapshot until the React polling view receives a snapshot. Without the build, the Python app continues serving the original pages.

`src/shared/navigation/navigation.js` owns browser routes and destination URLs. Each feature keeps its view in a JSX file, formatting and derivations in `data.js`, and server effects in a hook. Camera inference and mascot animation reuse the existing browser modules.

Remaining React work includes local capture and popup pages and the cloud dashboard and broadcaster camera. Keep the legacy routes available until migrated flows pass tests and real-device checks.

## Cloud reward rules

The account shell mounts the React editor in the settings panel. It stays
mounted across sidebar navigation and shares a snapshot with the top bar.
The feature lives under `src/features/rewardRules`. Keep preview field helpers in
`model/data.js`, channel reward summaries in `model/channelRewards.js`, server
interaction in `hooks/`, and rendering in JSX.
The quick editor pins its own revision on the first change. The full editor
keeps its original draft until save or discard. Both use `static/cloud/api.js`
and the same versioned backend commands. The public leaderboard omits credentials.

Without a React build, Python selects the compatibility adapter in
`static/cloud/legacyRewards.js`. Only this adapter activates the legacy form
template. Both editors use `static/cloud/rewardDraft.mjs` for draft conversion,
inactive fields, bonus preservation, binding checks and versioned save payloads.
They share the math in `static/cloud/rewardMath.mjs`.
Keep shared copy in the cloud resource provider. Feature styles for rules,
activity, leaderboard and Wrapped are loaded by their respective HTML pages.

Run `npm test` from `frontend` for draft, transport and boundary tests.

The stable entry at `/assets/react/app.js` loads route modules on demand.
Ship the entire `frontend/dist` directory together, including `chunks/`.
Both Python entry points use the same allowlist for versioned JavaScript.
