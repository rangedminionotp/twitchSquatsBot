# Streamlabs automatic counting test for Windows

This test runs independently of Chrome, Render, scene names and Browser Sources.
It starts in local test mode. Leave it unpaired to test without changing live totals.
If you downloaded the ZIP, extract it first. Run `scripts/install_counter.py`
with 64-bit Python 3.12. This downloads the model and installs dependencies
inside the extracted folder. It does not enable startup or open a camera.

## First run

1. Run `scripts/ExerfriesCameraTest.pyw` with Python 3.12 on Windows, or use
   the optional packaged build if available. Select the physical webcam that the native
   Streamlabs Video Capture Device uses. Click **Start test**. You can start
   Streamlabs before or after the test. Keep the test running or minimized.
2. If you want the test to start automatically, tick **Launch at Windows sign-in
   and watch for Streamlabs**. Keep the program at its current location.
   This creates a current-user Run entry named `Exerfries Camera Test`.
   Untick before moving or removing the file. **Stop counter** stops this session.
   Closing the window stops the helper until launched again.
3. **In unpaired test mode the webcam is used whenever Streamlabs Desktop is running**, including off
   air, minimized, or in a scene with the camera hidden. Fully exit Streamlabs
   to release this reader. The camera ID and name are saved in
   `%LOCALAPPDATA%\Exerfries\streamlabs-test.json`. Test reps are memory-only.
   No microphone, recorded video, or saved landmarks.

## Hardware check off air

- Leave the real overlay and its URL alone. Use an isolated test scene with the
  native camera. Close Chrome. While seated or out of frame, verify zero reps.
- Stand with both shoulders and one entire leg in view. Squat and stand back
  up twice. Expect **2**. Stay standing. The number should remain **2**.
- In two test scenes using different camera crops, do one rep after each
  switch. Expect **4**. The helper sees the selected device before scene crops.
- Fully exit Streamlabs. Expect **Waiting for Streamlabs Desktop**. Reopen it
  with the helper still running. One complete rep should bring the test to **5**.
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
3. Choose the set size on the dashboard, enable live sync, then start the
   counter. Wait for **Live sync** before exercising. The server waits for a
   fresh Twitch live observation. Paired counters check permission before opening
   the camera. A paused set, another camera lease, disabling sync, a lost connection
   or the daily limit will stop the reader. Hidden scenes still count while live.
   Twitch status may lag by up to two minutes. Stop the counter to release immediately.
   Twitch reward listening is a separate opt-in under Auto count.
4. The first rep starts an automatic set if there is no active set. Otherwise
   the existing free set takes priority. Pause or end in Live control.
   Missed or offline reps are not replayed. Local reps may exceed cloud reps.
   Stop sync or unpair on the dashboard to revoke access. **Forget PC** removes
   only the local credential. The Windows tool targets the production host.

## Rebuild in a separate Windows Python 3.12 environment

```powershell
python -m pip install -r scripts/requirements-streamlabs-test.txt
./scripts/build_streamlabs_test.ps1
python -m unittest discover -s tests/python -p test_streamlabs_counter.py -v
```

The build downloads the pinned MediaPipe Pose Landmarker Lite model if absent,
checks SHA-256, bundles the model and runs the executable with `--self-test`.
That test exercises the Windows bitmap conversion, async bridge and model with
generated pixels. It does not enumerate devices, start a webcam, monitor
processes or change login settings.
