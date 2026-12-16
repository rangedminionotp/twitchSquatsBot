# Exerfries Windows Counter

Manual launches open **Test mode**, even on a paired computer. From the Start menu
choose **Exerfries Windows Counter**. For a Python source installation, extract
the ZIP, run `scripts/install_counter.py` with 64-bit Python 3.12, then open
`scripts/ExerfriesCameraTest.pyw`. The source installer downloads the model and
installs dependencies inside the extracted folder. It does not enable startup.

## Test mode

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
- If camera access fails, check Windows desktop camera permissions and close
  other camera apps. Some drivers only allow exclusive use. The helper retries
  the saved device and never switches to another automatically.
  If a scene uses the existing Camera Feed URL, it still needs Camera Studio
  for the picture. This helper does not replace that video feed.

## Optional live counting

1. Sign in to exerfries.onrender.com. Set a daily limit in Live control.
2. Open Streamlabs → Auto count. Get a one-time code away from the broadcast.
   Stop the test, choose **Pair PC** and enter the code within five minutes.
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
   Stop sync or unpair on the dashboard to revoke access. **Forget PC** removes
   only the local credential. The Windows tool targets the production host.

## Optional Windows sign-in

In **Live counter**, pair and select a camera, then check **Launch live counter
at Windows sign-in**. On the next sign-in the helper waits minimized for
Streamlabs, a fresh Twitch live status and explicit dashboard permission.
Closing the window stops the helper for this session. Clear the checkbox
before moving or removing the app. The per-user Run value is named
`Exerfries Camera Test` for compatibility. Losing the pairing cannot
automatically start a local camera test.

## Rebuild on Windows

Build from the full repository using x64 Python 3.12, a .NET SDK and Windows SDK.
The packaged app uses a shared, video-only Windows reader. The source version
uses Python WinRT. No device keys or account data are included.

```powershell
python -m pip install -r scripts/requirements-streamlabs-test.txt
./scripts/build_streamlabs_test.ps1
python -m unittest discover -s tests/python -p test_streamlabs_counter.py -v
```

The build verifies the pose model checksum. Setup runs the embedded counter
with `--self-test` before installing it. The check uses generated pixels,
the actual pose model and the two-rep demo in a hidden window. It does not
exercise physical camera access. Only verified builds are copied to
`output/ExerfriesCounterSetup.exe`. Use `-StageOnly` for an unverified
build pending signing in `.test-data/streamlabs/dist`. If Windows requires
signed software, do not disable protection. Use an approved build.
