# Windows counter offline regression

Run from the repository root in the counter's Python environment. The soak
needs psutil. Video replay also needs OpenCV, MediaPipe and the local model at
`.test-data/streamlabs/pose_landmarker_lite.task`. Use local labelled clips
and replace the example paths and expected counts with your own.

```powershell
python -m tests.manual.counter_soak --minutes 480
python -m tests.manual.counter_video .test-data/clip.webm 6
python -m tests.manual.counter_video .test-data/clip.webm 6 --seconds 300
```

If another package owns the `tests` namespace, set `$env:PYTHONPATH = "$PWD"`
in the test shell and run the files directly, for example
`python tests/manual/counter_soak.py --minutes 480`.

The soak advances a virtual clock in the real watcher and detector. Each
minute has ten complete reps and three incomplete ones interrupted by a
Streamlabs restart, loss of permission and a frame stall. Every accepted rep
must fall in its own two-second window. Reader and pose objects must close.
The model, network and camera are simulated. This measures recovery and
control flow, not physical device or native model stability.

Default video mode runs six positive variants and two negative controls
with fresh models. Timed mode keeps the model alive, restarts detector state
at clip boundaries and logs process RSS and threads at the end of each pass.
Compare the cumulative failure count and inspect the memory trend. Exit
status is nonzero for count mismatches. Keep clips and JSON logs local.

## Offline results on 2026-12-16

- Eight virtual hours, 276,719 frames, 4,800 of 4,800 reps, 1,440 interrupted
  partial reps discarded, all 1,441 reader and pose sessions closed.
- Three clips with 4, 6 and 2 labelled reps. Baseline, mirrored, dimmed,
  brightened, reduced resolution and dropped frames improved from 69/72 to
  72/72 after the finish hold adjustment. Still and masked-leg variants
  counted zero across all six runs. These are repeated views of 12 reps.
- Before the adjustment, a 300.05 s replay of the four-rep clip counted
  420/420 across 18,480 frames. RSS rose from 168.85 to 203.89 MiB.
  After the adjustment, a 300.92 s replay of the six-rep clip counted
  456/456 across 26,904 frames. RSS rose from 162.94 to 180.53 MiB.
  Different clips make these unsuitable for a direct memory comparison.
  A multi-hour run with the actual model remains unverified.
- Run the companion, counter and cloud studio unit suites for worker,
  one-use ticket, temporary SQLite and loopback HTTP coverage. The installed
  Windows app also passed its offline self-test, Dry Run and local export.
