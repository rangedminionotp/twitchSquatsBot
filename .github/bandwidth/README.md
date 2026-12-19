# Exerfries service budget

The scheduled workflow on main controls only the Exerfries Render web service.
Manual guard runs always perform read-only checks. Scheduled, cloud clock and owner fallback runs can change service
state only if the exerfries-bandwidth environment sets EXERFRIES_GUARD_ENABLED
to 1. Remove that variable or set it to 0 to pause automation. Leave a manual
suspension in place by disabling automation before taking over a budget pause.

Use a main-only environment with EXERFRIES_SERVICE set to the service ID and
EXERFRIES_RENDER_GUARD stored as an environment secret. Required Render scopes
are service read/write and monitoring read. Do not grant secret file access.
Restrict workflow editing to trusted maintainers. Changing the service ID alone
cannot target another hostname.

At minutes 03, 13, 23, 33, 43 and 53 UTC, check the public /rules response for the specific application
budget denial (95% or above). Also check the service's Render total MB series
since the UTC month began against 4864 of 5120. Either signal is sufficient.
The application has its own conservative opening balance and a 98% fallback.
Never sum the two estimates. Provider data can lag, GitHub can delay runs, and
the allowance is shared by the workspace. This does not cap the invoice.

Only a confirmed Render suspension creates a signed receipt in GitHub Actions
artifacts. In the following UTC month, resume only if the latest suspension
matches that receipt and Render reports just the user suspension reason. Check
/health after resume. A manual suspension, changed event, or billing hold stays
in place. No camera sync or account writes are issued by the guard.

If receipt upload fails, the signing key changes, the receipt expires, or
the event is missing, inspect Render before manually resuming. Do not rotate
the key during a budget pause without planning for manual recovery. Check the
Actions page after long periods of repository inactivity. Public repository
schedules can be disabled after 60 days without activity. Check Twitch event
listening after a long pause, as events may have been missed.

## Independent GitHub clock

Set a 10 minute wait timer on the secret-free exerfries-guard-clock environment.
Set the repository variable EXERFRIES_CLOCK to 1 and dispatch exerfries-clock.yml
with mode protect once on main. Each tick queues its successor before requesting
the guard in a separate workflow. The timer has Actions write permission and
no Render credentials. A human dispatch of the guard itself remains read-only.
The guard requires both switches and a first-attempt GitHub Actions bot clock
dispatch for this path. Its concurrency group serializes all budget decisions.

Use probe to check two read-only ticks. The second tick (verify) ends the probe.
To stop the chain, set EXERFRIES_CLOCK to 0 and cancel pending ticks. To stop
all service changes, also set EXERFRIES_GUARD_ENABLED to 0 in exerfries-bandwidth.
The native schedule checks the budget independently and restarts a missing chain.
If GitHub delays or drops both paths, inspect the Actions runs and restart with
protect on main. The independent encrypted traffic report uses a separate timer.

## Missing check email

Use an independent Healthchecks.io Simple check with a 10 minute period and
15 minutes of grace. At about 25 minutes without a successful automatic check,
two expected ticks have passed and the monitor can alert before 30 minutes.
Enable email on the check and verify the recipient. Store its HTTPS UUID ping URL
only as EXERFRIES_GUARD_HEARTBEAT in the main-only exerfries-bandwidth environment.
The monitor starts counting after its first success. Verify a natural automatic
run and the monitor's last ping. Manual checks, retries of a workflow, failed
guards and missing pause receipt uploads must not refresh it.

With no URL configured the notification step is inactive. A bad response or
network outage fails that step after retries without changing the budget
decision. Monitoring does not require Windows. A missing ping can also mean a
delivery failure. Check Actions and Render before intervening. Maintenance
that disables automatic protection also stops these pings.

## Optional Windows fallback (disabled after cloud migration)

The scheduled task ExerfriesBandwidthFallback runs windows_watch.py with
pythonw -I every five minutes in the signed-in user's session. The script uses
the installed GitHub CLI session. It never receives the Render key. If no
successful automatic run started in the previous 9.5 minutes and no recent
automatic run is pending, it sends the exerfries-bandwidth-fallback event.
The same guard handles that event only for the repository owner. It uses the
same concurrency group, service checks, environment switch and receipt rules.
A manual guard dispatch never makes changes and does not count as a heartbeat.
The legacy watcher does not recognize bot workflow dispatches. Leave it disabled
while using the cloud clock to avoid extra checks. A success confirms the dispatch
was accepted, not that the guard completed. Check the individual Actions run.
The installed script is a local copy in %LOCALAPPDATA%\Exerfries\Bandwidth.
Disable the Windows task to stop backup dispatches. The environment switch
controls Render changes for both paths.
