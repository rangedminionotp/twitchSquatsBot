# Exerfries Windows Counter

## Install and update

Choose **Download for Windows** under **Streamlabs → Windows counter**.
For the standalone installer, open `ExerfriesCounterSetup.exe`, confirm installation
and launch **Exerfries Windows Counter** from Start. No separate Python setup is needed.
For the auto-updating version, open `Exerfries.appinstaller` in Windows App Installer and
choose **Install**. This version includes Python, the model and the reader.
Windows checks for updates on launch and in the background. **Settings → Check for updates**
shows availability without stopping an active session. Quit when convenient
to allow a pending upgrade. If moving from the ZIP edition, first disable its
optional launch at sign-in and quit it. Only the App Installer edition auto-updates.

Manual launches open **Test mode**, even on a paired computer. From the Start menu
choose **Exerfries Windows Counter**. For a Python source installation, extract
the ZIP, run `scripts/install_counter.py` with 64-bit Python 3.12, then open
`scripts/ExerfriesCameraTest.pyw`. The source installer downloads the model and
installs dependencies inside the extracted folder. It does not enable startup.

## Local troubleshooting

Open **Settings → Export diagnostics** to save a JSON file in
`%LOCALAPPDATA%\Exerfries\Diagnostics`. Export works offline. It uses the most
recent pre-stream check in this session, if available. It does not start a
new check, access the camera or send anything. The file omits account and
device names, credentials, frames, rep totals and raw exception text.

- **camera_permission** — allow desktop camera access in Windows Settings.
- **camera_retry** — check for a blocked or disconnected camera.
- **sync_lost** or **rep_skipped** — check connectivity and run Pre-stream check.
- **duplicate_ignored** — the counter discarded a repeated rep.
- **set_changed** — the request belonged to a previous set or expired session.

The signals are counts of status messages since launch. A single outage
can cause several messages. A failed live sync check is expected in Test mode
when live sync is disabled.

## Before going live

Select your camera and click **Pre-stream check**. The check lists devices,
verifies the local model and looks for Streamlabs Desktop in your session.
If paired, it requests a read-only status for Twitch, daily limit, sync and
counter availability. It cannot start a set, enable sync or send reps.
Detection alone cannot confirm that the driver will deliver camera frames.
**Check again** refreshes the results. Unknown status can also mean that the
server still needs an update.

**Hide to tray** keeps the current mode running. Click the cat to restore the
window or right-click for checks, test mode, dashboard, stop and quit.
**Stop counting** releases the camera without changing dashboard preferences.
Closing the window exits the helper.

## Test mode

- **Dry Run** runs a local broadcast with synthetic poses.
  Expect three reps over two sets, a simulated overlay going from 10 to 7,
  recovery from a dropped reply, a network outage and a Streamlabs restart.
  The test uses an in-memory service and discards the session on exit.
  No pairing, camera, live sync or Twitch broadcast is needed.
- **Try 2 reps** sends two simulated movement cycles through the detector and
  animates the cat twice. No webcam, Twitch account or Streamlabs session is required.
- **Start camera test** opens the selected webcam locally, even with Streamlabs
  closed. Choose **Stop test** to release it. Stop testing before switching modes.
- Tests never send events to the server. The test count resets on the next run
  or mode change. No microphone, recordings or saved landmarks are used.

## Hardware check off air

- Select the physical camera used in Streamlabs and choose **Start camera test**.
  Verify that sitting still or moving out of frame produces no reps.
- Stand with both shoulders and one entire leg in view. Squat and stand back
  up twice. Expect **2**. Stay standing. The number should remain **2**.
- A partially hidden leg can pause a rep for up to 0.8 seconds while both
  shoulders, both hips and at least one knee stay visible. Hidden frames
  never count toward a stable squat or standing position. If you leave
  the frame, stand tall again before starting the next rep.
- Test a scene switch. The helper sees the physical camera before any scene crops.
- The counter checks hip descent and return, torso position and knee bend.
  After a long hold (over five seconds from the confirmed bottom to standing),
  stand again to reset. Very shallow or slow reps can be missed. Sitting down
  and standing up quickly can still resemble a squat.
- When the stream or connection drops, the live reader closes and waits for
  permission again. Start a fresh rep after reconnecting. A lost acknowledgement
  can be retried once using the same ticket. Offline movement is never queued.
- If camera access fails, check Windows desktop camera permissions and close
  other camera apps. Some drivers only allow exclusive use. The helper retries
  the saved device and never switches to another automatically.
  If a scene uses the existing Camera Feed URL, it still needs Camera Studio
  for the picture. This helper does not replace that video feed.

## Optional live counting

1. Sign in to exerfries.onrender.com. Set a daily limit in Live control.
2. Open Streamlabs → Auto count. Get a one-time code away from the broadcast.
   Stop the test, open the gear at the top right, choose **Pair PC** and enter the code within five minutes.
   Verify the Twitch login shown. The scoped device token is stored with
   Windows DPAPI under your current user. Pairing disables sync until you opt in.
3. Choose the set size on the dashboard, enable live sync, then select **Live counter**
   and **Start counter**. Wait for **Live sync** before exercising. The server waits for a
   fresh Twitch live observation. Live counters check permission before opening
   the camera. A paused set, another camera lease, disabling sync, a lost connection
   or the daily limit will stop the reader. Hidden scenes still count while live.
   Twitch status may lag by up to two minutes. Stop the counter to release immediately.
   Twitch reward listening is a separate opt-in under Auto count.
4. The first rep starts an automatic set if there is no active set. Otherwise
   the existing free set takes priority. Pause or end in Live control.
   Missed or offline reps are not replayed. Local reps may exceed cloud reps.
   Stop sync or unpair on the dashboard to revoke access. **Settings → Forget PC** removes
   the local credential and disables launch at sign-in. The Windows tool targets the production host.

## Optional Windows sign-in

In **Live counter**, pair and select a camera, then check **Launch live counter
at Windows sign-in**. On the next sign-in the helper waits minimized for
Streamlabs, a fresh Twitch live status and explicit dashboard permission.
Closing the window stops the helper for this session. Clear the checkbox
before moving or removing the app. The MSIX edition registers an optional
Windows startup task, disabled by default. For the ZIP, the per-user Run value is named
`Exerfries Camera Test` for compatibility. Losing the pairing cannot
automatically start a local camera test.

## Rebuild on Windows

Build from the full repository using x64 Python 3.12, a .NET SDK and Windows SDK.
The packaged app uses a shared, video-only Windows reader. The source version
uses Python WinRT. No device keys or account data are included.

```powershell
python -m pip install -r scripts/requirements-streamlabs-test.txt
./scripts/build_streamlabs_test.ps1 -Msix -StageOnly
python -m unittest discover -s tests/python -p 'test_streamlabs_*.py' -v
```

For a local standalone installer run `./scripts/build_streamlabs_test.ps1` without flags.
It runs an offline install check with synthetic frames and two test reps before
copying the unsigned installer to `output/ExerfriesCounterSetup.exe`. Sign and verify
it before public distribution. A trusted HTTPS URL ending in `/ExerfriesCounterSetup.exe`
can be used for `WINDOWS_INSTALLER_URL` instead of an auto-update feed.

The build verifies the pose model checksum. Stage-only builds stay under
`.test-data/streamlabs/package` with an offline feed. Never distribute these.

For a release, use a trusted code-signing certificate in CurrentUser/My.
Pass its thumbprint, a stable HTTPS feed and an increasing four-part version.
Keep the package name, publisher and feed URL stable across releases.

```powershell
./scripts/build_streamlabs_test.ps1 -Msix -Version 1.0.0.0 -Feed $env:WINDOWS_INSTALLER_URL -CertificateThumbprint $env:COUNTER_SIGNER
```

The release build signs and verifies the MSIX and runs the payload's
`--self-test` with generated pixels and two simulated reps before copying
the pair to `output/windows/<version>`. Use a trusted build machine that
permits the payload test. Keep Windows protection enabled.
Publish the versioned MSIX first and then the App Installer file at the feed
URL. Serve the files with HTTPS, byte ranges and the respective MIME types
`application/msix` and `application/appinstaller`. Use a stable URL ending in
`/Exerfries.appinstaller` without credentials or query parameters.
Verify installation and an upgrade on a test PC with sync off. Configure
`WINDOWS_INSTALLER_URL` on the web service once the feed is ready. Without
this variable the dashboard continues to offer the source ZIP.
