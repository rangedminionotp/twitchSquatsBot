# Exerfries service budget

The scheduled workflow on main controls only the Exerfries Render web service.
Manual runs always perform read-only checks. A scheduled run can change service
state only if the exerfries-bandwidth environment sets EXERFRIES_GUARD_ENABLED
to 1. Remove that variable or set it to 0 to pause automation. Leave a manual
suspension in place by disabling automation before taking over a budget pause.

Use a main-only environment with EXERFRIES_SERVICE set to the service ID and
EXERFRIES_RENDER_GUARD stored as an environment secret. Required Render scopes
are service read/write and monitoring read. Do not grant secret file access.
Restrict workflow editing to trusted maintainers. Changing the service ID alone
cannot target another hostname.

Every ten minutes, check the public /rules response for the specific application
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
