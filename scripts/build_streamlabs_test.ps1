$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$stage = '.test-data/streamlabs'
$model = "$stage/pose_landmarker_lite.task"
New-Item -ItemType Directory -Path $stage -Force | Out-Null
if (-not (Test-Path -LiteralPath $model)) {
    Invoke-WebRequest -Uri 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task' -OutFile $model
}
if ((Get-FileHash -LiteralPath $model).Hash -ne '59929E1D1EE95287735DDD833B19CF4AC46D29BC7AFDDBBF6753C459690D574A') {
    throw 'Unexpected pose model checksum'
}
python -m PyInstaller --noconfirm --windowed --onefile --name ExerfriesCameraTest --log-level WARN --specpath $stage --workpath "$stage/build" --distpath "$stage/dist" --add-data "pose_landmarker_lite.task;." --hidden-import mediapipe.tasks.c --collect-binaries mediapipe --collect-submodules winrt.windows --collect-data winrt --exclude-module sounddevice --exclude-module scipy --exclude-module PyQt5 --exclude-module pytest --exclude-module IPython scripts/streamlabs_test.py
if ($LASTEXITCODE) { throw 'Build failed' }
$exe = (Resolve-Path "$stage/dist/ExerfriesCameraTest.exe").Path
$test = Start-Process -FilePath $exe -ArgumentList '--self-test' -WindowStyle Hidden -Wait -PassThru
if ($test.ExitCode) { throw 'Hardware-free self-test failed' }
New-Item -ItemType Directory -Path output -Force | Out-Null
Copy-Item -LiteralPath $exe -Destination output/ExerfriesCameraTest.exe
