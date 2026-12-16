param([string]$VerifiedReader, [switch]$StageOnly, [switch]$Msix,
      [string]$Version, [string]$Feed, [string]$CertificateThumbprint)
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
$fx = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
$sdk = (Get-ChildItem "$env:ProgramFiles\dotnet\sdk" -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
$csc = "$sdk\Roslyn\bincore\csc.dll"
$metadata = (Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\UnionMetadata\10.*\Windows.winmd" | Sort-Object FullName -Descending | Select-Object -First 1).FullName
if (!$metadata -or !(Test-Path $csc)) { throw 'Install .NET SDK and Windows 10/11 SDK to build the camera reader' }
$common = @('/nologo','/nostdlib','/platform:x64','/optimize+',"/r:$fx\mscorlib.dll","/r:$fx\System.dll","/r:$fx\System.Core.dll","/r:$fx\System.Runtime.dll")
if ($VerifiedReader) {
    if ((Get-FileHash -LiteralPath $VerifiedReader).Hash -ne '6D712C3AF35060E4BB020C892AADF4CA630DA2A071BBCE05B9921A76F103366B') {
        throw 'Unrecognized reader build'
    }
    if ((Resolve-Path $VerifiedReader).Path -ne [IO.Path]::GetFullPath("$stage/ExerfriesReader.exe")) {
        Copy-Item -LiteralPath $VerifiedReader -Destination "$stage/ExerfriesReader.exe"
    }
} else {
    & dotnet $csc @common "/out:$stage/ExerfriesReader.exe" "/r:$fx\System.Runtime.WindowsRuntime.dll" "/r:$fx\System.Runtime.InteropServices.WindowsRuntime.dll" "/r:$metadata" scripts/streamlabs_counter/Reader.cs
    if ($LASTEXITCODE) { throw 'Camera reader build failed' }
}
$cat = (Resolve-Path static/cloud/lift-rep.webp).Path
$format = '--onefile'
$dist = "$stage/dist"
if ($Msix) {
    if (!$StageOnly -and (!$CertificateThumbprint -or !$Feed -or !$Version)) {
        throw 'A release needs -Feed, -Version and -CertificateThumbprint. Use -StageOnly for offline validation.'
    }
    $format = '--onedir'
    $dist = "$stage/msix-dist"
    & dotnet $csc @common /target:winexe "/out:$stage/ExerfriesPackage.exe" "/r:$fx\System.Runtime.WindowsRuntime.dll" "/r:$fx\System.Runtime.InteropServices.WindowsRuntime.dll" "/r:$metadata" scripts/streamlabs_counter/Package.cs
    if ($LASTEXITCODE) { throw 'Windows package helper build failed' }
}
python -m PyInstaller --noconfirm --windowed $format --name ExerfriesCounter --log-level WARN --specpath $stage --workpath "$stage/build" --distpath $dist --add-data "pose_landmarker_lite.task;." --add-data "$cat;static/cloud" --add-binary "ExerfriesReader.exe;streamlabs_counter" --hidden-import pystray._win32 --hidden-import mediapipe.tasks.c --collect-binaries mediapipe --exclude-module winrt --exclude-module sounddevice --exclude-module scipy --exclude-module PyQt5 --exclude-module pytest --exclude-module IPython scripts/streamlabs_test.py
if ($LASTEXITCODE) { throw 'Build failed' }
if ($Msix) {
    $payload = "$dist/ExerfriesCounter"
    Copy-Item -LiteralPath "$stage/ExerfriesPackage.exe" -Destination $payload
    & "$PSScriptRoot/pack_counter.ps1" -Payload $payload -StageOnly:$StageOnly -Version $Version -Feed $Feed -CertificateThumbprint $CertificateThumbprint
    return
}
$exe = (Resolve-Path "$stage/dist/ExerfriesCounter.exe").Path
$installer = "$stage/dist/ExerfriesCounterSetup.exe"
& dotnet $csc @common /target:winexe "/r:$fx\System.Windows.Forms.dll" "/r:$fx\Microsoft.CSharp.dll" "/resource:$exe,Counter" "/out:$installer" scripts/streamlabs_counter/Setup.cs
if ($LASTEXITCODE) { throw 'Installer build failed' }
if ($StageOnly) {
    Write-Warning 'Staged only. Installer has not passed verification. Do not distribute.'
    Get-FileHash $installer
    return
}
$test = Start-Process -FilePath (Resolve-Path $installer).Path -ArgumentList '--verify' -WindowStyle Hidden -PassThru
if (!$test.WaitForExit(75000) -or $test.ExitCode) { throw 'Hardware-free installation test failed' }
New-Item -ItemType Directory -Path output -Force | Out-Null
Copy-Item -LiteralPath $installer -Destination output/ExerfriesCounterSetup.exe
Get-FileHash output/ExerfriesCounterSetup.exe
