# Exerfries Play lab

Local, single-channel prototype. Install the frontend and cloud Python dependencies, then run `node frontend/play-lab/serve.mjs` from the project root with Python on PATH. Visit http://127.0.0.1:18736/. This preview runs independently of the production entry point. The loopback server serves local files and accepts same-origin JSON POSTs to `/lab/donations`.

Open /#play and /#host in the same browser profile. Demo progress lives under `exerfries.play-lab.v1` in local storage. Use Reset local demo to start over. Do not rely on the wallet or the demo roles for actual authorization. Simulation buttons only affect the local demo.

- Start Arm raises, simulate 15 reps, finish, and confirm a reward. Test a second reward by starting another workout.
- Join this round in Viewer, choose Live control → Revenge Mode (/#revenge) and send a challenge in Streamer, then accept, skip or reflect as Viewer. The opening 25 energy is preloaded. Subsequent rounds start at zero. Simulate a streamer workout to refill energy.
- Optional local camera tracking uses MediaPipe in the browser and requires the existing local model at `../streamlabs/pose_landmarker_lite.task` relative to this worktree. Video is never sent to the server. Thresholds are experimental.
- Exercise, reward and feature definitions are in config.js. The local profile and Support tiers are in profile.json. game.js coordinates exercise.js, wallet.js, revenge.js and tipLedger.js. tipRules.js quotes a tip, tipAlerts.js selects media, and tipRequest.js persists the intent before settlement. Run `node --test frontend/play-lab/game.test.js` to test local settlement and motion logic.


## Support preview

Open /#support in one tab and /#host in a second. All eight video previews use bundled local media. The preview player starts muted.

- **Open Streamlabs** opens the broadcaster's real external tip page. Enter the amount there if you choose to make a real payment. Opening or returning from the page never credits the demo.
- **Simulate tip** sends a synthetic USD event to the existing Streamlabs parser and Donations settlement code using a disposable SQLite store. No provider worker starts. No real donations are received by the preview. Only the local receipt changes demo progress.
- In Streamer, choose Donations â†’ Edit local rules. The initial conversion uses the project's USD defaults with no bonuses or limits. The editor updates Play in other tabs of the same browser profile. Tips use the channel's Pacific day and accumulate across rounds. Reset local demo creates a fresh profile.
- Restarting the server discards local rules, receipts and daily usage. Browser progress stays until reset. Live settings and balances are never read or written.

The initial demo opens at $37 of $50. Simulating $13 plays the $10 tier and then Golden Kitten for the community goal. Each round can reach its goal once. New rounds reset the donation total to zero and retain the selected target. Streamer can edit the goal before the first simulated tip. Reset local demo restores the opening scenario. Previewing a clip is free and does not change totals.

Run `node --test frontend/play-lab/*.test.js` and `python -m unittest discover -s frontend/play-lab -p test_donation_lab.py` from the project root.

## Full console in an isolated test account

Build with `npm --prefix frontend run build`. From the repository root with the cloud dependencies and the root on PYTHONPATH, run `python tests/manual/cloud_preview.py`. Visit http://127.0.0.1:18090/viewer for the community flow or http://127.0.0.1:18090/preview/live for Live control, Leaderboard, History, Overlay Studio and settings. The disposable account and the Play sandbox have separate balances. No account password, live platform or production database is required. Run `python tests/browser/duo.py` with both loopback servers running, Playwright and Chrome available.

## Recovery and parallel local checks

A pending simulated tip keeps the original ID, amount, round and rules revision across browser reloads. Choose **Retry tip** in Support to look it up or replay the same request. Round changes wait for confirmation. A server restart discards the temporary database, so finish pending tips before restarting. To recover a damaged browser save, choose **Export local save** before confirming **Reset local demo**.

To use different loopback ports, set PLAY_LAB_PORT and DUO_CLOUD_PORT to distinct port numbers in the preview and test processes. DUO_SCREENSHOTS overrides the browser test output directory. Use a separate browser context for tests. The check explicitly drops one simulated receipt and reloads before retrying it.
