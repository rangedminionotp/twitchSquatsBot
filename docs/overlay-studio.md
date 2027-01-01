# Overlay Studio v2

## Runtime boundaries

- `OverlayEditor` coordinates selection and controls. `useStudioPreview` owns local samples, temporary effects and shuffle history. It has no network writer. Manual sends use the saved revision through `AnimationSender`.
- `useStudioPublication` manages drafts, undo and saving. `publication.js` pins the source revision and builds the validated payload. Channel bindings travel separately from the portable theme.
- `overlay_signals.py` reads recent events in the repository snapshot. Real signals expire after six seconds. Manual previews use an independent eight-second monotonic timer. Repeated reads keep the same event IDs for deduplication.

## Audit before implementation

Compared production 0ba7f5d3 to the offline reference, START-HERE and supplied refactoring brief. The subsequent Complete archive supplied Implementation v1.0. Use channel-local bindings, independent saved copies, revision checks and explicit Save & apply. Keep exact matches for legacy gifts and threshold matching for new presets. The sample localStorage state, names and media loader are not integration contracts. Baseline Node 139 passed. Cloud unittest 239 run, one skipped.

## Before and after

| Area in 0ba7f5d3 | Implementation and verification |
|---|---|
| Streamlabs setup, source actions, status, camera and Windows assistant | Kept SourceActions, AutoCount and OverlaySyncStatus. Cloud link, camera, pairing and feed tests passed. Browser checked the setup cards. Native camera, clipboard, pairing and live sync were not exercised. |
| Nine palettes, Pro and Open Beta, layout, fonts, colors and reset | Shared themes and original controls. Browser checked nine buttons, keyboard layout change and loaded fonts. Palette/reset, permissions and beta fallback covered by unit tests. All color combinations have not been compared visually. |
| Content switches, pixel cats, viewer reactions | Retained classic panels. The browser checked the classic controls and three companions plus None. Layers expose visibility and cat selection on flexible templates. Reaction choices and legacy false values have unit coverage. |
| Totals, set, supporter rotation, latest supporter, interactions and captions | Original renderer on classic layouts, same session, supporter and challenge components on flexible layouts. Unit tests cover snapshots and periods. Browser checked owed, missing numbers, custom metrics and settled captions. Live rotations and challenge countdown have not been visually timed in OBS. |
| Sub, resub, gift pools, exact exceptions, set celebrations, sounds | Kept the default mixer, shuffle bags, deduplication and Mochi/Arcade controls. Custom rules can use the full animation registry. Unit tests cover old picks, mute, gains, exact thresholds, completion and queues. Chrome tested individual clips and media decoding, not perceived volume. |
| Local trials, quick reactions, individual audition, manual sending | Separate playback histories. Tests cover the legacy sender, local isolation, changing clips mid-send, stale SSE, settled values and saved rule broadcasts in two Chrome readers. |
| Preview surfaces, zoom, full screen, undo, redo, discard, dirty state | Browser exercised three backgrounds, scale controls, full screen, edit history, bad import and failed apply. Tests cover concurrent revisions and editing through feed refresh. |
| Channel-specific settings, auth, SSE and old links | Added private slot bindings and revision checks. Tests cover two channels, two identically named rewards, invalid references, duplicate receipts, previous-theme fallback and original token continuity. Browser used local HTTP, fake Twitch catalog and real application SQLite and SSE paths. Real OAuth and provider delivery are unverified. |

Previously the JS alert pools, Python allowlists and HTTP asset routes enumerated the same clips. Settings were tied to three mixer groups, boolean visibility and fixed gift exceptions. A new rule now has an instance ID, a trigger, independent tiers and a registered action. Legacy controls remain available for existing accounts.

## Plan

1. Replace duplicated media lists in Python validation and JS players with shared definitions. Add versioned optional presentation data with bounded validation, defaults, lossless legacy reads and stale-write protection.
2. Preserve the original renderer for unedited layouts. Add composable layer renderers and one matcher for live and local signals. Keep settlement in event_repository and private bindings out of overlay tokens.
3. Build a responsive template/layer/rule navigator, live canvas and contextual inspector around existing controls. Keep legacy alert policies and explicit broadcasts available.
4. Verify generated fields, reward binding, independent templates, migration, group thresholds, access and isolation with temporary databases, browser contexts, regression suites and production build. Record evidence separately.

## Where to extend Studio

The entry point is Streamlabs → Overlay Studio. The left navigator selects a template, appearance, layer or rule. The center shows the shared CloudOverlayView and Test events. The right inspector is generated by Fields. At 900 CSS pixels or below these stack in selection, preview, inspector and test order. Studio uses a wider workspace than Live control to accommodate three columns.

The shared definition files live in `static/cloud/studio/`. Vite imports them through `frontend/src/shared/overlay/catalog.js` with JSDoc types. Python loads the relevant contracts through `squat_capture/cloud/overlay/studio/studio_schema.py`. JSON contains data only. React widgets, renderers and signal adapters stay in application code.

- `limits.json` defines template capacity, name length and integer tier bounds. Keep existing documents valid when changing these values. The editor, importer and server must enforce them independently. A full slot list prevents adding a slot-backed event, while other event types can still be added within the rule limit.
- In `triggers.json`, omit `decimal` for integer events. Set it for fractional amounts, even though saved tier thresholds are always whole numbers. Optional `inputLabel` replaces Quantity. Set either `rewardKey` for an existing paid rule or `tipProvider` for a supported donation source. Omit both for an unpriced preview. These keys belong to the trusted registry only.
- Local estimates use `previewReward.js`. Manual tests use `OverlayPreviews.saved_rule`. Both assume a fresh allowance. Real captions use the credited event amount, which can be lower after earlier tips. Changing the preview mapping does not enable a provider.

### Add a reward or a tier without editing code

1. In Event rules press + and choose Channel Points. Name the slot Coffee break. Select an existing reward from Twitch and choose an action. A reward ID must belong to this account and cannot be used twice. The picker disambiguates identical labels. An unbound slot still works in local tests. Reconnect unavailable rewards or explicitly disconnect them before applying. Only authorized listeners can receive real events.
2. Select Gift subs or Customize gift subs. Press Add tier, enter 25 and choose Choco Rush. Test 24, 25, 49 and 50. In Pixel Sunset these resolve to Night Shift, Choco Rush, Choco Rush and The Duplication Glitch. Exact only confines a tier to that quantity. Editing inherited gifts preserves the old exact 10, 20 and 50 exceptions. Turn off Exact only for any tiers you want to extend between thresholds.
3. Templates → Save a copy stores a private, unbound copy. Save & apply replaces the current channel design. Send manually → Send a saved rule targets open sources and is audience-visible. Individual legacy sends use saved mixer settings. Test events and clip auditions stay local.
4. In any layer expand Custom metrics. Add Coffee cups with preview value 42 and reuse it in a counter, progress bar and stats. Changing its name keeps references. Reassign all references before deleting. Missing live values show a dash or Not set. A new metric has no live accumulator until a trusted source supplies one.

### Channel Points playback and accounting

Select a Channel Points rule and use Refresh to reload the authorized broadcaster's enabled rewards. A renamed reward keeps its ID. A missing reward stays disconnected until the streamer explicitly chooses a replacement or clears the link. Preview rule works without a binding. Choose clips lists the entire registry, including Keyboard Warrior. An animation setting never creates a Twitch reward or changes a squat rule.

The existing EventSub receiver routes a redemption by broadcaster and redemption ID. The transaction classifies the event before batching or daily limits. A linked presentation-only event uses a separate, additive `studio_reaction_receipts` table for deduplication. It stores the channel ID and a digest of the receipt key until account deletion. No exercise receipt, participant, daily usage or Activity row is written. Exercise and separate challenge events keep their original receipts, including zero settlements. Both paths reuse the short-lived slot feed and each reader's inbox. Replays are rejected even after the feed expires or the reward is reassigned. Existing templates and activity rows need no rewrite.

### Add a clip

For a WebM with embedded sound and PNG poster, add `orbit.webm` and `orbit-poster.png` in `static/cloud/` and one assets.json entry such as `"orbit":{"title":"Orbit","group":"library","ms":6000,"player":"video","posterOnly":true}`. The HTTP allowlist, picker, validation, audition and saved-rule sender consume the same key. Leave posterOnly out for the original WebP fallback format, which requires both a WebP animation and poster. Sprite clips use the existing 13 × 5, 216 × 144 cell sheet format, PNG poster and MP3. Test the actual media duration, alpha and playback. Never include a remote URL.

### Add a property or control

The example in actions.json is `clip.fields.opacity` with kind range, unit %, min 0, max 100, step 1 and default 100. StudioEffect applies the fraction to the playing container. The slider, import, Python checks, copies, undo and export use its definition. Missing fields take defaults. Explicit zero remains zero. Test a missing value, both endpoints, a wrong type, save, import and reload. A genuinely new control kind also needs a widget in Fields.jsx and matching JS and Python validators. Use source for option providers and visibleWhen for a simple equality condition.

### Add an event source

For a hypothetical raid, register a trigger with title Raid, unit viewers, initial 1 and fields {} in triggers.json. Add an optional starter in seeds.json. The navigator, tier editor and simulator now have a definition. To go live, implement and authorize the provider adapter first. Verify the broadcaster, deduplicate provider receipts and publish a channel-local signal with stable opaque id, kind raid and positive integer quantity in the existing overlay snapshot. Test duplicate deliveries and scope denial. Use a slot for repeatable source instances. Keep unconnected definitions in tests until their transport is ready. Never derive a real debt change from the animation. The existing paid event listeners still depend on Reward rules and Twitch permissions.

### Add a layer or template

Register a layer such as a countdown in layers.json with a title, optional icon and typed fields. Register the same key in LayerRenderer.jsx and implement timer cleanup and a missing-state view. The generic commands handle duplicate, move, visibility and delete. For numeric readings add a trusted snapshot path in metrics.json or a source adapter for computed values. Preview-only values stay in component state.

To add a template, add a presets.json entry such as `"tiny":{"name":"Tiny","palette":"mint","layout":"compact","layers":[["count",{"source":"today"}],["cat"]],"events":["set"]}`. Each materialization creates fresh IDs. seeds.json entries are arguments in the order minimum, picks, volume and optional exact. They initialize new instances only. Use the blank preset to assemble an overlay from scratch.

## Storage, migration and rollback

- Old designs still live in studio.theme. Style keys stay at the top level to reuse the legacy renderer and palette entitlements. A missing template becomes a virtual schemaVersion 2 document in memory. Classic layout and inherited alerts remain enabled. Saving appearance alone retains that layout. Editing the layer stack materializes it and switches to flexible rendering. A disabled override suppresses its inherited alert. Removing an override restores inheritance if enabled.
- The server creates studio_library, studio_publications and studio_redemptions additively. The original overlay token and debt tables need no conversion. The authenticated apply command checks schema, ownership, Pro, revision and media inventory. Only a successful transaction notifies the channel. An opaque revision covers the saved theme and viewer reaction settings. Browser Sources ignore older numbered snapshots. Same-revision totals still update.
- Channel reward IDs live in private bindings. Copies and exports omit them, as well as preview values, viewer data and tokens. The short-lived redemption feed filters to the current revision and last six seconds. Old rows are pruned on the next bound redemption. The stream carries logical slots and settled amounts. Runtime histories are per player, so independent sources can draw different random clips for the same real event. A saved-rule manual send specifies a single validated clip for all readers.
- Limits per document are 32 layers, 32 slots, 24 rules, 16 tiers per rule and 48 KiB of validated design. Each channel has 12 saved copies. Import accepts the v2 design envelope. Offline prototype v1, unknown fields and future versions are rejected. Legacy account migration is separate from file import. In-memory drafts survive failed saves and conflicting refreshes within the open editor. Save a copy or export before closing it.
- Before evolving the schema, archive anonymized legacy fixtures and add idempotent migration tests. Add readers and validation before enabling new writers. Recheck disabled controls, zero volume and exact quantities. Maintain the old renderer until Browser Sources have refreshed. Existing sources running a pre-v2 JS bundle need one refresh for v2 effects.
- On each successful apply, studio_publications.previous retains the prior raw theme, reaction mode and bindings for that channel. An invalid theme falls back to the earlier readable theme or defaults. The new writer blocks overwriting unrecognized saved data. For recovery, back up the database first, validate the previous snapshot offline, restore all three values together in a transaction, increment revision and notify readers. There is no automatic destructive rewrite or operator rollback button. Test rollback on a copy before any real rollout.

## Verification

Run from the worktree root with frontend dependencies, cloud Python dependencies and Chrome available.

```sh
npm --prefix frontend test
npm --prefix frontend run build
python -m unittest discover -s tests/python -p "test_cloud*.py"
python tests/browser/studio.py
```

The browser test additionally requires Playwright. Set STUDIO_SHOTS to an existing folder to save screenshots. The server binds to loopback and uses a disposable database and a stub Twitch reward inventory. All browser requests outside the test origin are blocked. Test events are separate from the fixture injections used to exercise real settlement.

At this revision 152 Node tests passed. The cloud run executed 244 tests with one POSIX-only skip on Windows. The Vite production build passed. External development tools ran ESLint on changed JS and JSX and TypeScript checkJs on catalog, document, validation and playback. No package changes were required. A temporary Raindrop trigger and testIntensity field render through the actual RuleEditor and Simulator using Vite SSR. Chrome passed 1440, 1024, 390 and 720 CSS pixel checks including a long reward, duplicate quantity, layer bindings, failed media, reduced motion, bad imports, offline apply, app reload, two SSE readers and mid-play replacement. 720 models a 1440-wide desktop at double zoom. Browser UI zoom and native OBS/Streamlabs were not exercised. The browser muted audio output and verified decoding and playback events only. No production sessions, credentials or data were used.

## Changed files

- `AGENTS.md`
- `docs/overlay-studio.md`
- `frontend/src/studio/alerts/AnimationSender.jsx`
- `frontend/src/console/CloudConsole.jsx`
- `frontend/src/shared/overlay/overlayDesign.js`
- `frontend/src/studio/editor/OverlayEditor.jsx`
- `frontend/src/studio/preview/OverlayPreview.jsx`
- `frontend/src/studio/preview/OverlayStage.jsx`
- `frontend/src/console/streamlabs/StreamlabsSetup.jsx`
- `frontend/src/overlay/feed/cloudOverlayFeed.js`
- `frontend/src/shared/overlay/daydream.js`
- `frontend/src/overlay/layers/LayerRenderer.jsx`
- `frontend/src/overlay/local/OverlayView.jsx`
- `frontend/src/overlay/effects/players/PeachyDaydream.jsx`
- `frontend/src/shared/overlay/setFX.js`
- `frontend/src/overlay/effects/players/StudioEffect.jsx`
- `frontend/src/shared/overlay/catalog.js`
- `frontend/src/studio/model/document.js`
- `frontend/src/studio/fields/Fields.jsx`
- `frontend/src/studio/editor/LayerEditor.jsx`
- `frontend/src/studio/editor/Library.jsx`
- `frontend/src/studio/navigation/Navigator.jsx`
- `frontend/src/shared/overlay/playback.js`
- `frontend/src/studio/preview/previewReward.js`
- `frontend/src/studio/preview/useStudioPreview.js`
- `frontend/src/studio/publication/useStudioPublication.js`
- `frontend/src/studio/publication/publication.js`
- `frontend/src/studio/rules/RuleEditor.jsx`
- `frontend/src/studio/preview/Simulator.jsx`
- `frontend/src/shared/overlay/validation.js`
- `frontend/tests/cloudOverlayFeed.test.js`
- `frontend/tests/studioV2.test.js`
- `squat_capture/cloud/reports/activity/activity_records.py`
- `squat_capture/cloud/web/routes/core_actions.py`
- `squat_capture/cloud/integrations/twitch/eventsub/local_eventsub.py`
- `squat_capture/cloud/overlay/studio/overlay_design.py`
- `squat_capture/cloud/overlay/studio/overlay_previews.py`
- `squat_capture/cloud/overlay/live/overlay_repository.py`
- `squat_capture/cloud/overlay/live/overlay_signals.py`
- `squat_capture/cloud/overlay/studio/overlay_studio.py`
- `squat_capture/cloud/web/routes/read_routes.py`
- `squat_capture/cloud/server.py`
- `squat_capture/cloud/overlay/studio/studio_publication.py`
- `squat_capture/cloud/overlay/studio/studio_schema.py`
- `squat_capture/cloud/integrations/twitch/eventsub/subscriptions.py`
- `static/cloud/choco-rush-poster.png`
- `static/cloud/choco-rush.webm`
- `static/cloud/cloud-overlay.css`
- `static/cloud/golden-kitten-poster.png`
- `static/cloud/golden-kitten.webm`
- `static/cloud/live-control.css`
- `static/cloud/rewardMath.mjs`
- `static/cloud/studio/actions.json`
- `static/cloud/studio/assets.json`
- `static/cloud/studio/layers.json`
- `static/cloud/studio/limits.json`
- `static/cloud/studio/metrics.json`
- `static/cloud/studio/presets.json`
- `static/cloud/studio/seeds.json`
- `static/cloud/studio/themes.json`
- `static/cloud/studio/triggers.json`
- `tests/browser/studio.py`
- `tests/python/test_cloud_studio_v2.py`
