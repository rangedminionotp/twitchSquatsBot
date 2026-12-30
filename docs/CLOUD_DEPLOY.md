# Cloud deployment

## Render

Sync the existing Blueprint in `render.yaml`. Keep the persistent disk and
encryption key unchanged. Render generates a separate `CLOUD_EVENTSUB_SECRET`
for the HTTPS webhook at `/eventsub`. Keep that secret stable across releases.
Deploy the matching code revision manually if automatic deploys are off.

Normal login requests identity only. Each broadcaster opens **Account settings
→ Reward rules → Authorize Twitch**, chooses their own custom rewards, saves
the rules, then selects **Live events → Enable listening**. Wait for verification
before testing. Stopping listening blocks new events for that channel. Signing
out alone leaves the listener running. Avoid running a second local listener
for the same channel and counter.

If Twitch rejects the reward list, check the broadcaster's Affiliate or Partner
status and Channel Points settings. An empty list means the channel should
create a custom reward first. Never paste tokens into logs or support requests.

## Tiered bandwidth guard

Set `CLOUD_BANDWIDTH_GUARD` on the web service. A single integer is the
monthly allowance in MiB (5120 for 5 GiB). Use `0` or leave it unset to
disable. For a mid-month start use `allowance,YYYY-MM:opening`. Read the
workspace bandwidth meter in Render Billing, round up to MiB and add a
safety margin for reporting lag and service-initiated traffic. The opening
balance applies only to that UTC month. On restart the higher of the opening
balance and the persisted reservation wins. Do not enter a running total as
an additional charge. Recheck Billing during the month and raise the floor
if other services consume the allowance.

| Estimate | Response |
| --- | --- |
| 80% | Owner-only notification in the console bell and a server warning |
| 90% | Serve compact Overlay animations and the Activity mascot GIF at their usual URLs. Pause other uncached public media, fonts and WASM of at least 128 KiB and Windows downloads. |
| 95% | Also pause public pages, sign-ins, shared rankings, anonymous assets and new Overlay pages. Existing Overlay data feeds and signed-in consoles can continue. |
| 98% | Maintenance. Reject new events, reads and writes, close live feeds at the next packet and stop background integrations. Only the health check stays available. |

Paused requests return a small uncached 503 with a one-hour retry interval.
Downloads that would cross a cutoff can be refused early. A write already
underway when the budget runs out can still commit. Check its status before
retrying. Twitch events can be missed and subscriptions may need to be
reconnected after prolonged maintenance. The service resumes automatically
at the next UTC month. Verify the listening status after recovery.

The single running instance reserves HTTP headers, bodies and event stream
packets before sending, including revalidations. It adds 5% overhead. Only
monthly byte totals are persisted in `<CLOUD_DATABASE>.traffic.sqlite3`.
A restart can overcount up to 64 KiB. If the ledger is unavailable, restore
its storage and restart the service. Do not delete the ledger during deploys.

This is a local estimate. Provider accounting, traffic from other services,
outbound API calls, proxy responses and continued maintenance or health
traffic can differ. No application limit guarantees a maximum Render invoice.
Check the [workspace meter](https://dashboard.render.com/billing) for billed
usage. The independent public download budget below can remain disabled.

## Optional public download budget

Leave `CLOUD_PUBLIC_DOWNLOAD_MB` unset or set it to `0` to disable this guard
(the default). To allocate 1 GB to large public downloads, set
`CLOUD_PUBLIC_DOWNLOAD_MB=1000` on the web service and restart it. Choose a
budget below the remaining workspace allowance. Activation does not import
past traffic from Render.

- All visitors share one quota for public images, audio, videos, fonts and
  camera WASM of at least 128 KiB on disk. A new camera session or an uncached
  animation may fail to load after the limit. HTML, JS, CSS, small assets,
  signed-in Windows downloads, APIs, Twitch callbacks and event streams remain
  available.
- The origin reserves the compressed response body size when gzip is used and
  the original size otherwise. A 304 costs nothing here. A disconnected client
  still consumes the reservation. A request that won't fit gets an empty 429
  with Retry-After until the next UTC month. Smaller files can still fit.
- The per-month byte counts persist next to the cloud database in
  `<CLOUD_DATABASE>.downloads.sqlite3`. A restart or a changed limit keeps the
  current month's count. When disabled no reservations are made. If the ledger
  is inaccessible the guarded requests return 503.
- This is only a download budget. It excludes response headers, unguarded
  traffic and other workspace services. Monitor actual outbound usage in the
  Render dashboard. It cannot guarantee a bill limit or prevent DDoS.

Visible Live control and Overlay Studio tabs use authenticated change notices.
A separate pool allows six console streams, up to two per account. Hidden tabs
disconnect. Additional tabs or failed streams fall back to conditional reads
every 2.5 seconds. The read-only Overlay has its own pool.

## Alternative invite-only cloud beta

No infrastructure has been created. This is a template, not a verified production
deployment. Local port 8080 must never be exposed. Keep one Python process/instance.

## Budget and prerequisites

User budget: USD 10/month including recurring extras. DigitalOcean lists a regular
1 GiB / 1 vCPU Droplet at USD 6/month as checked 2026-10-11. That is a candidate for
a small allowlisted beta, not a capacity guarantee. Taxes, domain registration,
off-server backup storage and transfer overages are extra. Check the final quote
before purchasing; do not add paid databases, load balancers or managed services.
[Official pricing](https://www.digitalocean.com/pricing/droplets).

Required human choices: hosting account and region, a hostname you control, final
cost approval, an operator for OS/security updates and a confidential Twitch app.
Use a domain/subdomain with HTTPS, not a public tunnel to the existing local app.

## Server preparation (operator checklist)

1. Provision a supported Linux host with Python/venv, nginx and certificate tooling.
   Configure SSH keys and a firewall allowing SSH only from your admin IP and
   HTTP/HTTPS publicly. Port 8090 is loopback only; do not open it in the firewall.
2. Create an unprivileged `squatcapture` service user. Place reviewed source under
   `/opt/squat-capture`, owned by the operator, not writable by the service user.
   Create a virtual environment there; install `requirements-cloud.txt`.
3. Create `/var/lib/squat-capture` owned by `squatcapture`, mode 700. Store secrets in
   `/etc/squat-capture/cloud.env`, root-owned mode 600. Use `.env.cloud.example` as
   a template, with `CLOUD_DATABASE=/var/lib/squat-capture/cloud.sqlite3`,
   `CLOUD_DEV=0`, and `CLOUD_ORIGIN=https://YOUR_HOST` (no trailing slash).
   Also create `/var/backups/squat-capture`, owned by `squatcapture`, mode 700, and
   set `CLOUD_BACKUP_DIRECTORY=/var/backups/squat-capture` plus
   `CLOUD_BACKUP_RETENTION_DAYS=7`.
4. Generate and retain a stable Fernet key separately from backups. Supply the
   confidential Twitch client ID/secret and a random EventSub secret. Never place
   secrets in Git, shell history, browser screenshots or support tickets.
5. Set `CLOUD_ALLOWED_USERS` to a comma-separated list of approved **numeric Twitch
   user IDs**, including `CLOUD_COMMUNITY_OWNER_ID`. For public signups set
   `CLOUD_PUBLIC_REGISTRATION=1` (the default in the Render launcher only).
   Only the owner can pause new signups from **Account settings → Overview**.
   Existing broadcasters and invited IDs can still log in during a pause.
   Viewer-only accounts do not qualify as existing broadcasters. Set the
   environment flag to `0` and restart to require an invitation for all
   broadcaster logins, including returning users. Existing sessions remain valid.
6. Register exactly `https://YOUR_HOST/auth/callback` in your Twitch web application.
   Start with `CLOUD_ENABLE_EVENTS=0` until HTTPS and login checks pass.
7. Point DNS to the host and obtain a valid TLS certificate for it. Replace every
   `example.invalid` in `deploy/cloud/nginx.conf.example` and certificate paths.
   Validate the config with `nginx -t` before enabling it. This repo does not obtain
   or install certificates; configure and test automated renewal yourself.
8. Install `deploy/cloud/squat-capture.service` as a systemd unit, reload systemd,
   then run the same fail-closed check used by systemd:
   `sudo -u squatcapture /opt/squat-capture/.venv/bin/python -m squat_capture.cloud.preflight`.
   It validates the public origin, Twitch configuration, owner admission, timezone,
   absolute database location and data-directory permissions without printing secrets.
   Fix every `FAIL`; `WARN database bootstrap` is expected before the first start.
   Then start the service. Check `/health` through HTTPS, server restart recovery,
   secure cookies, unauthorized API rejection, and tenant isolation.
   From a separate machine, run
   `python -m squat_capture.cloud.smoke https://YOUR_HOST`. This read-only check
   verifies the health/public pages, anonymous API boundary, static allowlist and
   security headers. Add `--oauth` only when you intend to create one transient
   login state and validate the Twitch redirect plus secure state cookie.
9. Enable EventSub, restart and authorize event scopes from each tester's account.
   Save rules, enable listening and wait for verification. Confirm provider events
   rather than relying on mocked tests. Stop listening before planned teardown.

nginx terminates TLS, limits requests and strips forwarded headers. Python limits
concurrent request threads and sets socket timeouts; application writes and login
attempts are throttled. These measures do not substitute for a deployment review.
Default URL/error logs are suppressed to avoid credential and overlay-link leakage;
monitor health, service restarts, resource usage and coarse error counts instead.

## Backup, restore and deletion

- Back up SQLite with its backup API (not by copying a live partially-written file).
  Use `python -m squat_capture.cloud.backup /absolute/new-backup.sqlite3` with the
  service environment supplied. The command refuses to overwrite an existing file.
- Install `deploy/cloud/squat-capture-backup.service` and `.timer`, then enable the
  timer with `systemctl enable --now squat-capture-backup.timer`. Test immediately
  with `systemctl start squat-capture-backup.service`; inspect its journal and open
  the new snapshot with `PRAGMA integrity_check` before relying on the schedule.
  The job removes only its own `cloud-YYYYMMDDTHHMMSSZ.sqlite3` files older than the
  configured 2-90 day retention and never follows symlinks.
- Backups contain personal records and encrypted tokens. Encrypt off-host backups,
  restrict access and adopt a documented short retention (for example seven days).
  The operator must implement retention/off-site copies; they are not automated here.
- Keep the Fernet key separately backed up. Without it, stored tokens are unreadable.
- Test restore to an isolated copy with events/donation connections disabled and no
  public ingress. Use a new path, check SQLite integrity and counters before promotion.
  A production restore must happen while the service is stopped. Preserve the current
  database for rollback; do not overwrite it without an explicit operator decision.
- Users can delete live account data after Twitch subscriptions are cleaned up.
  Backups may retain that data until expiry. A restored old backup may resurrect
  deleted accounts, sessions or overlay links: reconcile deletions and invalidate
  sessions/overlay links before exposing a restored service. Provider grants are
  revoked separately through Twitch/Streamlabs/StreamElements account settings.

## Release gate: not yet passed

- Real Twitch OAuth refresh/revocation and signed EventSub callbacks.
- Two-account isolation and real sub/gift/Bits/redemption events.
- Real donation sockets, currency rules, disconnect/reconnect and duplicates.
- Browser model/CSP, real webcam accuracy, OBS/Streamlabs window capture, long streams.
- HTTPS renewal, reboot, backup/restore, deletion and budget/resource alerts.
- Optional League integration still belongs to the local version, not this cloud beta.

Do not advertise this as fully production-ready until these checks are recorded.
