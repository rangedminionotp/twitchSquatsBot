# Cloud preview: multi-user software

This is an **experimental, separate entry point**, not a production deployment.
The existing `python -m squat_capture` local app and local data remain unchanged.
Do not expose the local app's port 8080 through a public tunnel.

## Storage boundaries

`Store` keeps its public API for callers and owns the connection lifecycle.
Account, listener, overlay and event repositories share its connection factory.
The event repository commits the receipt, counter and alerts together. An
overlay notification is emitted only after a successful commit with changes.

## Reward edits and channel reports

The handler factory in `server.py` wires the use cases to SQLite adapters.
`reward_rates.py` owns the edit policy. `reward_repository.py` owns the transaction
and delegates credential handling to the donation adapter. The editor captures
`rules_revision` from `GET /api/me` with the fields it displays. Send that same
revision with `POST /api/rules`, `/api/reward-rates` and `/api/donations`.
A stale revision returns HTTP 409 with code `rules_conflict`. Keep the draft and
let the user reload the current values before editing again. Never replay a
stale payload with a fresh revision. Progress and live events do not change
the revision. Clients open during an upgrade should reload before editing.

`activity_records.py` records event details in the event transaction.
`activity.py` validates inputs and assembles results returned by `ActivityQueries`.
The leaderboard and annual report share the same ranking query and viewer
identity rules. Public ranking years come from contribution receipts only.
The HTTP layer never queries the sharing table directly.

Run `python -m unittest discover -s tests/python` to exercise the dependency
checks and simultaneous editing tests along with the rest of the suite.

## Adding a cloud feature

Put the feature's rules and use case in its own module. Keep it independent of
HTTP and SQLite by accepting the operations it needs as arguments. Register its
authenticated JSON POST commands from `FEATURES` in
[`server.py`](../squat_capture/cloud/server.py). The registry supplies the
authenticated actor ID, validates the declared payload fields, and applies the
shared session, origin, CSRF, and rate-limit checks. Commands are broadcaster-only
unless they explicitly allow viewer sessions. A command can map its own expected
errors to HTTP responses without changing the built-in routes.

For an independently approved increase to Squats Owed, the registration callback
receives `credit_owed_once`. The feature chooses the recipient, amount, and stable
event ID after checking eligibility. The adapter records the receipt and applies
the credit atomically. Use a stable source name unique to that feature. The
callback covers the credit and receipt. If a future use case must commit other
feature state in the same transaction, give that use case a storage adapter that
owns the whole transaction.

## Implemented

- Viewer Community Squats: separate Viewer Twitch sessions, a public `/viewer`
  page, browser-local personal calibration and pose detection, cumulative
  contribution runs, daily 100 cap, Community Count, speed flags and broadcaster
  revocation. See [Viewer Community local MVP](VIEWER_COMMUNITY.md).
- Manual free-capture sets (1–500 reps), separate from the redemption queue;
  accepted reps reduce overall debt without adding new debt.
- Twitch reward picker and stream-ID-based completion totals. Stream status is
  polled every 60 seconds; only a live observation newer than 120 seconds receives
  stream completion increments. Offline/unknown increments remain lifetime-only
  and are not retrospectively assigned to a stream.
- Optional per-account Streamlabs and StreamElements donation connections with
  encrypted, write-only credentials and independent amount/currency/rep rules.
  Configure only one provider for the same payment feed: different provider IDs
  cannot reliably deduplicate a payment relayed through both services.
- Twelve-hour browser sessions, bounded connection concurrency, request timeouts and rate limits.
- Production defaults to allowlisted broadcasters. The Render launcher enables
  public Twitch signup by default. The configured owner can pause or resume new
  signups under **Account settings → Overview → Public registration**. This setting
  persists across restarts and has no effect on Twitch event listening.
- Account deletion after EventSub cleanup, SQLite backup command and deployment
  templates. Deletion does not remove historical backups or revoke provider grants.

- Twitch authorization-code login, with server-side identity validation.
- Browser-bound, expiring, single-use OAuth state.
- SQLite user isolation: mutations use the server session's user ID, never an ID
  supplied by the browser. Account login does not overwrite existing counters.
- Encrypted OAuth credentials and recoverable overlay keys (Fernet); hashed session and overlay lookups.
- HttpOnly / SameSite cookies; Secure and `__Host-` prefix outside development.
- Origin + CSRF verification for all mutations; bounded JSON bodies.
- Personal manual owed counter and read-only, revocable OBS overlay link.
- No default request-URL logs, referrers or response caching that disclose links.
- Per-account reward/sub/gift/Bits rules, strict validation and authenticated editing.
- Durable FIFO redemption queue: Channel Points never add owed; support events
  only add owed, never queue. Completed challenge reps also pay down future owed.
- Transactional receipts, counter increments and enqueue; concurrent duplicate
  delivery is counted once. Redemption IDs are also deduplicated across message IDs.
- Optional `/eventsub` receiver with HMAC/raw-body verification, message-age checks,
  expected subscription ID, callback and broadcaster matching. Disabled by default.
  Gift recipient subscribe events are ignored; gift batches are counted once.
- Background token validation at startup and every 55 minutes (or sooner near
  expiry). A 401 triggers a serialized per-user refresh and identity recheck.
- Rotated refresh tokens are encrypted and saved before revalidation, so a
  temporary validation outage does not lose the rotated credential.
- Confirmed unusable authorization clears only that user's credentials and web
  sessions, preserves counters/queue, and rejects further incoming events for
  that user. Provider/network failures retry without deleting credentials.
- Compare-and-swap credential writes prevent stale refresh/revocation responses
  from overwriting a newer login. Auth health never exposes tokens or raw errors.

- Opt-in EventSub provisioning, complete paginated inventory reconciliation,
  per-account enable/stop controls, verification and revocation tracking. Only
  subscriptions matching this exact callback and broadcaster are managed.
- Missing scopes, verification pending, provider failures and rate limits are
  distinct from listening. Signed verification can arrive before create returns.

- Persisted, per-account FIFO challenge start/resume/pause; completion waits for
  manual next. Idempotent start command IDs prevent lost replies starting the next job.
- Exclusive 15-second camera leases and cumulative progress acknowledgments.
  Progress, owed deduction and lifetime completion update in one transaction;
  duplicate/reordered reports cannot increment twice. Owed never becomes negative.

- Authenticated `/camera` page: Webcam/Capture modes, camera selection, permission
  and model errors, hidden-window pause, pinned browser-side MediaPipe inference.
- Account/run-scoped local outbox saved before reporting; lost acknowledgments
  retry safely. Expired lease recovery requires explicit review before reapplying
  a saved cumulative total. Webcam mode never increments counters.

**Not part of this milestone:** deployment and production operational hardening.
Camera code is covered by mocked integration tests; real-device accuracy and
OBS/Streamlabs window capture still require validation.
No camera/video upload is implemented. No existing local credentials or counters
are imported. Cloud browser sessions expire after 12 hours;
background token maintenance does not extend browser sessions. Sign out ends
the browser session, not the underlying Twitch grant. Revoking access on Twitch
is discovered during validation. Existing read-only overlay links remain valid.

## Local developer setup

1. Use the project's virtual environment and install `requirements-cloud.txt`.
2. Create a **separate confidential web application** in the Twitch developer
   console. The local app's public/device-flow Client ID is not the cloud client.
   Register `http://localhost:8090/auth/callback` exactly for development.
3. Supply environment variables listed in `.env.cloud.example`. This is a template;
   the server does **not** automatically load `.env` files. Do not paste secrets in
   screenshots, Git commits or issue reports. Use an environment/secret manager.
4. Generate a Fernet key once, store it securely separately from the database,
   and keep it stable across restarts. Losing it makes stored credentials unreadable.
5. Run `python -m squat_capture.cloud`, then open `http://localhost:8090`.
6. To test Viewer contributions, sign in once as the broadcaster, set
   `CLOUD_COMMUNITY_OWNER_ID` to that numeric Twitch ID, restart, then open
   `http://localhost:8090/viewer`. See [the Viewer guide](VIEWER_COMMUNITY.md).
7. Sign in, change the manual owed total, generate an overlay URL and add it to
   OBS as a Browser Source. Resetting the URL revokes the previous one. Treat it
   as private: it grants read access but does not grant control access.

The listener binds **only to 127.0.0.1**. There is no fake-login HTTP endpoint.
The preview uses its own `.cloud-data/cloud.sqlite3`, ignored by Git. If you set
`CLOUD_DATABASE` elsewhere, protect that location and its backups yourself.

## Tests

```text
python -m unittest tests.python.test_cloud -v
python -m unittest tests.python.test_community -v
python -m unittest discover -s tests/python -q
```

Install cloud dependencies before treating the first command as a cloud check.
Without cryptography, local-only test discovery skips the cloud tests.
Tests use fake OAuth responses and temporary databases; they do not authenticate
with Twitch or touch real local application data.

## Open Beta

The Render launcher defaults to Open Beta. Other deployments default to off.
`CLOUD_OPEN_BETA=1` or `0` sets the initial state. The site owner can switch
**Account settings → Overview → Open Beta · Free Pro access** at any time.
The saved setting takes precedence over the initial state across restarts.
The verified Twitch user ID configured as `CLOUD_COMMUNITY_OWNER_ID` always
has Pro. Registration, Twitch permissions and counter sync remain independent.
The beta has no automatic end date.

Plan responses report effective access in `plan.pro` and beta status in
`plan.open_beta`. Permanent grants and paid memberships are never rewritten.
Free accounts see the classic palette in place of a saved Pro palette after
the beta ends. The saved design remains intact until the next explicit save.

## Opt-in live EventSub (controlled developer testing only)

Keep `CLOUD_ENABLE_EVENTS=0` for local development. To test real webhooks, first
provide an HTTPS reverse proxy on public port 443 with the protections below;
set `CLOUD_DEV=0`, `CLOUD_ORIGIN=https://your-host` and update the registered Twitch
redirect to `https://your-host/auth/callback`. The Python listener stays loopback-only.
Set a stable random `CLOUD_EVENTSUB_SECRET` (32–100 ASCII characters) and explicitly
set `CLOUD_ENABLE_EVENTS=1`. Restart the service. Do not expose port 8080 or the
Python listener directly. No tunnel, proxy or public host is provisioned for you.

In the cloud account page:

1. Select **Authorize event permissions** to grant read access to redemptions,
   subscriptions and Bits. Default sign-in requests identity only.
2. Load your Twitch rewards and select the reward that adds squats and the reward
   that feeds the cat. Set the counts and the shared daily Channel Points limit
   per viewer, then save the rules and select **Enable listening**. The daily limit
   affects the squat counter and resets at midnight in the broadcaster's daily
   rep limit time zone, or UTC if unset. Paid support uses its own rules. Twitch
   may still charge points for a redemption that exceeds the app's limit.
3. Allow about a minute for reconciliation and Twitch callback verification.
   Only **Twitch events listening** means all requested subscriptions are enabled.
4. **Stop listening** immediately rejects incoming notifications; the worker
   deletes managed remote subscriptions on its next successful cycle. Signing
   out does not stop listening. Disabling the server flag blocks all callbacks
   but does not delete existing Twitch subscriptions: stop users first and wait
   for cleanup before disabling it.

The app token is obtained server-side and never returned to the browser. This
worker is single-instance only. Inventory failure never means “no subscriptions.”
Revoked subscriptions cannot be revived by a stale enabled inventory result.
For persistent pending/revoked status, inspect Twitch permissions; stop and wait
until cleanup completes before enabling again. Keep the callback secret stable:
rotating it requires deleting/recreating the remote subscriptions.

In Account settings → Reward rules, pause each event type without losing
its saved amount or reward binding. The switches control Exerfries counting
only. Pause the reward in Twitch as well to stop viewers spending points.
Each gift batch, Cheer or tip pays its base rate for each complete unit,
plus each enabled bonus for every full bonus threshold in that event.
Remainders never carry between events. A 500 Bits base worth 10 squats and
a 1,000 Bits bonus worth 10 yield 30 for 1,000 Bits and 60 for 2,000 Bits.
Saving Reward rules converts a compatible old bundle total to its extra
amount. Discounted bundles keep their original total and priority.
Tip bonuses use the selected provider's currency. Pausing the base rate
leaves independent bonuses active. The provider must be connected.

Single subscriptions, add-squats redemptions and fries redemptions each
advance their own channel-wide counter. A threshold change or reward rebind
starts that counter over. Replays and over-limit redemptions never advance
it. Each eligible redemption uses one slot in the viewer's daily allowance.
New subscription events exclude gifts. Twitch resubscription notices use the same
subscription rate and retain the viewer's name for the live leaderboard. Twitch
does not include a common purchase ID across both notification types, so the app
pairs one notice of each type for the same viewer and tier within ten minutes.
Automatic renewals without a shared Twitch notice are unavailable to the app.
Gift batches use their total once.

### Read-only subscription checks

Open **History → Activity → Twitch subscriptions** with all filters cleared.
While the channel listens for subscription rewards, a background worker reads
the [current subscriber list](https://dev.twitch.tv/docs/api/reference/subscriptions)
using the existing channel permission. The first complete scan establishes a
baseline. Subsequent checks run every ten minutes, sooner after notices, with
at least two minutes between scans. Refresh Activity to see the latest result.
Incomplete scans keep the last successful snapshot. Pausing the listener or
disabling subscription rewards clears the snapshot and starts a new baseline.

The private check stores current eligible subscriber IDs and tiers, pending
changes, and review flags. It shows up to 25 recent flags from the last seven
days. Compare these with the Twitch subscriber report before making corrections.
Membership changes, gaps in reported months and two credits within 24 hours
are clues, not proof of a charge. Gifts, trials and multi-month plans can affect
membership. The monitor never creates rewards, edits balances or controls capture.

#### Checking renewals without a Twitch notice

In **History → Activity → Twitch subscriptions**, authorize chat reading and
enable badge checks separately. They default to off. The optional reader
uses `user:read:chat` and never enables replies. It compares subscriber and
founder badge months for current eligible members of this channel. It does
not store chat messages. Silent viewers may never provide badge data.

Use **Import Twitch report** for the current unedited English subscriber
CSV (up to 2 MB and 20,000 rows). The channel login must appear in the file.
Only exact logins and tiers matched to a fresh, complete Twitch snapshot
are considered. The original file is not saved. The channel owner, gifted
seats and trials are excluded. A first observation without known tenure
sets a baseline. Later increases from either source share one review per
viewer ID and cumulative month. Refresh Activity after two minutes to allow
late notices to arrive. Pausing subscription monitoring clears observations,
pending reviews and the badge opt-in.

An increase is not evidence of a specific payment. Verify the actual renewal
time independently before confirming. The form uses the browser time zone
and the displayed current single-sub rate. Batch rates cannot be applied.
Confirmation adds one manual entry only to Activity and rankings. A matching
late notice takes precedence over this entry. Neither importing a report
nor reviewing an observation changes the balance, camera sync or Wrapped.

### Streamlabs tips

1. [Register a Streamlabs OAuth application](https://dev.streamlabs.com/docs/register-your-application).
   The redirect URI must match `CLOUD_ORIGIN` plus `/auth/streamlabs/callback`.
   For the hosted app use `https://exerfries.onrender.com/auth/streamlabs/callback`.
   Add test accounts to the Streamlabs whitelist until the app is approved.
2. In the service environment set `CLOUD_STREAMLABS_CLIENT_ID` and
   `CLOUD_STREAMLABS_CLIENT_SECRET` and restart. Keep both outside Git. Without
   these settings new connections are unavailable and existing feeds keep working.
3. In **Account settings → Donations** choose **Connect with Streamlabs**.
   The [Streamlabs profile](https://dev.streamlabs.com/reference/user) must provide
   a Twitch ID matching the signed-in channel. Missing or different IDs prevent a
   new connection. Authorization and reconnection leave tip crediting paused.
4. Set the currency and rate under **Streamlabs tips**. New channels default to
   2 squats per whole USD with no per-tip or daily cap. A $500 tip adds 1,000
   squats before bonuses. Existing channels keep their saved limits. To remove
   them, set both fields under **Squat limits** to 0 and save. Optional limits
   include bonuses and use the daily rep timezone (UTC if unset) for daily resets.
   **Tip simulator** models a fresh day locally. No payments or receipts are created.
5. Select Paid support or Both in **Reward rules** and optionally add a tip bonus.
   Only **Enable tips** starts listening. **Pause tips** stops new credits.
   Neither setting changes Windows camera sync. No historical backfill or
   automatic reversal of refunds is performed.
6. In **Overlay Studio**, add **Streamlabs donations** under Event rules to
   customize animation thresholds in the configured currency. Only credited
   tips play. The caption uses the actual credit after limits. Test events are
   local. Save and apply to publish your alert choices.

Exerfries requests only [socket.token](https://dev.streamlabs.com/docs/scopes).
The [event feed](https://dev.streamlabs.com/docs/socket-api) includes other event
types, which the tip adapter ignores. OAuth access and refresh tokens are discarded
after the exchange. The encrypted socket token survives restarts. Disconnect clears
the saved credential and stops crediting tips immediately. The worker can take up to
15 seconds to close. Reconnect if the socket token is revoked. Disconnecting here
does not revoke the authorization on Streamlabs.

Existing StreamElements connections retain their settings. Avoid connecting
the same tip feed through both platforms.

## Dashboard links

Open these links while signed in as a broadcaster. A copied link restores the
filters within the signed-in channel. It does not grant access to another channel.

| Page | Example path |
| --- | --- |
| Live control | `/dashboard` |
| Activity | `/dashboard/history?month=2026-12` |
| Year in review | `/dashboard/history/wrapped?year=2026` |
| Leaderboard | `/dashboard/history/leaderboard?year=2026&type=feeders` |
| Streamlabs | `/dashboard/streamlabs` |
| Account settings | `/dashboard/settings` |
| Live events | `/dashboard/settings/live-events` |
| Reward rules | `/dashboard/settings/rewards` |
| Privacy | `/dashboard/settings/privacy` |

Activity and Leaderboard show 25 entries per page. Use `page=2` for entries 26–50.
Changing filters returns to the first page. Activity accepts one of `day`, `week`
(the Monday date), `month`, or `year`. Repeat `event` for multiple
choices, e.g. `?event=gifts&event=bits`. Selecting a viewer by name in the list
adds a channel-specific `viewer_ref` for exact matches. The leaderboard accepts
`type=challengers` or `type=feeders` (older `type=rescuers` links still work), a fixed `year` or a rolling `period`
(`today`, `week`, `month`, `year`, `all`) and a `viewer` search. Today starts at
midnight and this week starts on Monday in the channel's timezone.

The Python server serves known dashboard paths after checking the broadcaster
session. Keep `dashboard_paths.py` in sync with the client when adding pages.
Legacy dashboard fragments and `/account` bookmarks are updated in place.

## Remaining work before inviting streamers

With the React bundle built (`npm --prefix frontend ci`, then
`npm --prefix frontend run build`), broadcaster sign-in opens `/dashboard`.
Live control reads the signed-in broadcaster's existing cloud state.
Prepare a queued challenge or free set, open `/camera`, start the camera and
select Capture challenge. Camera Studio runs pose inference locally and sends
only cumulative rep counts through the existing per-run capture protocol.
In the dashboard's **Streamlabs** tab, create and save the private **Camera Feed**
URL as a Browser Source on the same computer. The URL stays the same until reset.
Start the camera in Camera Studio each time you stream. The browsers exchange
video directly over WebRTC while the server exchanges short-lived signaling.
The separate read-only Overlay URL displays the squat counter. Twitch reward
rules, event listening and account data are available under Account settings.

1. Validate token lifecycle with a real confidential Twitch test application.
   Automated tests use provider mocks only. The current maintenance loop is for
   a small single-instance preview; it is not a distributed job scheduler.
2. Validate the opt-in EventSub lifecycle against real Twitch callbacks, including
   reconnect, revocation and restart. Automated coverage uses signed fixtures and
   a fake provider only; no real subscriptions have been created by this work.
3. Validate `/camera` on real devices, test recovery/permissions and OBS window
   capture. Stream sessions and free capture are implemented. Inference
   currently runs at up to 12.5 FPS on the main thread; benchmark before considering
   a worker. See [camera usage and protocol](CLOUD_CAPTURE.md).
4. Validate `/viewer` with two Twitch accounts and real phone/desktop cameras,
   including calibration, refresh/retry, daily rollover, flags and revocation.
5. Test React Live control, Camera Studio and the read-only overlay together.
   Exercise paused sets, refresh recovery and overlay URL rotation.
6. Review and exercise the supplied HTTPS proxy/service templates, backup restore,
   enrollment and deletion flow in a deployment security review. These are not
   deployed or verified on a production host. See [deployment reference](CLOUD_DEPLOY.md).
   The standard-library HTTP listener is not an Internet edge server.
7. Validate on two real Twitch accounts and OBS, then select a host and budget.
   SQLite is a single-instance preview choice, not a multi-replica database.

No hosting account, paid resource, DNS record or public URL is created by this
milestone. Do not call this a publicly launchable service yet.
The user has explicitly deferred deployment. The optional local Riot/League gate
has not been ported into the multi-user cloud service.

References: [Twitch code flow](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/)
and [token validation requirements](https://dev.twitch.tv/docs/authentication/validate-tokens/),
plus [EventSub subscription management](https://dev.twitch.tv/docs/eventsub/manage-subscriptions/).
