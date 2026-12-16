param([Parameter(Mandatory)][string]$Payload, [switch]$StageOnly,
      [string]$Version, [string]$Feed, [string]$CertificateThumbprint)
$ErrorActionPreference = 'Stop'
$tools = (Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Directory |
    Where-Object { Test-Path -LiteralPath "$($_.FullName)\x64\makeappx.exe" } |
    Sort-Object Name -Descending | Select-Object -First 1).FullName
if (!$tools) { throw 'Install Windows SDK packaging tools' }
$folder = Join-Path $PSScriptRoot '../.test-data/streamlabs/package'
$publisher = 'CN=Exerfries Offline Preview'
if ($StageOnly) {
    if (!$Version) { $Version = '1.0.0.0' }
    if (!$Feed) { $Feed = 'https://offline.invalid/Exerfries.appinstaller' }
} else {
    if ($CertificateThumbprint -notmatch '^[A-Fa-f0-9]{40}$') { throw 'Specify a signing certificate thumbprint' }
    $cert = Get-Item -LiteralPath "Cert:\CurrentUser\My\$CertificateThumbprint"
    if (!$cert.HasPrivateKey -or $cert.NotAfter -lt (Get-Date)) { throw 'Missing or expired signing key' }
    $publisher = $cert.Subject
}
if ($Version -notmatch '^[1-9][0-9]*(\.[0-9]+){3}$' -or
    $Feed -cnotmatch '^https://[a-zA-Z0-9.-]+/(?:[a-zA-Z0-9_-]+/)*Exerfries\.appinstaller$') {
    throw 'Use a four-part version and a stable HTTPS URL ending in /Exerfries.appinstaller'
}
$publisher = [Security.SecurityElement]::Escape($publisher)
$name = "Exerfries-$Version.msix"
$url = $Feed.Replace('Exerfries.appinstaller', $name)
New-Item -ItemType Directory -Path $folder -Force | Out-Null
$msix = Join-Path $folder $name
foreach ($file in 'ExerfriesCounter.exe','ExerfriesPackage.exe','_internal/streamlabs_counter/ExerfriesReader.exe',
                  '_internal/pose_landmarker_lite.task','_internal/static/cloud/lift-rep.webp') {
    if (!(Test-Path -LiteralPath "$Payload/$file")) { throw "Missing Windows counter file $file" }
}
if (Get-ChildItem -LiteralPath $Payload -Recurse -File -Force | Where-Object {
    $_.Name -match '^(\.env.*|desktop\.device|streamlabs-test\.json|.*\.(sqlite3?|db|pfx|pem|key))$'
}) { throw 'Private files found in package input' }
python -B -c "from PIL import Image,ImageOps; import sys,pathlib; p=pathlib.Path(sys.argv[1]); cat=Image.open(p/'_internal/static/cloud/lift-rep.webp').convert('RGBA'); [ImageOps.pad(cat,(s,s),method=Image.Resampling.NEAREST).save(p/f'Cat{s}.png') for s in (44,50,150)]" $Payload
if ($LASTEXITCODE) { throw 'Could not prepare app icons' }
@"
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:desktop="http://schemas.microsoft.com/appx/manifest/desktop/windows10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap desktop rescap">
 <Identity Name="Exerfries.Counter" ProcessorArchitecture="x64" Publisher="$publisher" Version="$Version"/>
 <Properties><DisplayName>Exerfries Windows Counter</DisplayName>
 <PublisherDisplayName>Exerfries</PublisherDisplayName><Logo>Cat50.png</Logo></Properties>
 <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0"/></Dependencies>
 <Resources><Resource Language="en-us"/></Resources>
 <Applications><Application Id="Counter" Executable="ExerfriesCounter.exe" EntryPoint="Windows.FullTrustApplication">
 <uap:VisualElements DisplayName="Exerfries Windows Counter" Description="Streamlabs squat counter"
  BackgroundColor="transparent" Square44x44Logo="Cat44.png" Square150x150Logo="Cat150.png"/>
 <Extensions><desktop:Extension Category="windows.startupTask" Executable="ExerfriesPackage.exe" EntryPoint="Windows.FullTrustApplication">
 <desktop:StartupTask TaskId="ExerfriesSignIn" Enabled="false" DisplayName="Exerfries Windows Counter"/>
 </desktop:Extension></Extensions>
 </Application></Applications>
 <Capabilities><rescap:Capability Name="runFullTrust"/><DeviceCapability Name="webcam"/></Capabilities>
</Package>
"@ | Set-Content -LiteralPath "$Payload/AppxManifest.xml" -Encoding utf8
& "$tools/x64/makeappx.exe" pack /d $Payload /p $msix /o | Select-Object -Last 10
if ($LASTEXITCODE) { throw 'MSIX validation or packaging failed' }
@"
<?xml version="1.0" encoding="utf-8"?>
<AppInstaller xmlns="http://schemas.microsoft.com/appx/appinstaller/2018" Version="$Version" Uri="$Feed">
 <MainPackage Name="Exerfries.Counter" Publisher="$publisher" Version="$Version" ProcessorArchitecture="x64" Uri="$url"/>
 <UpdateSettings><OnLaunch HoursBetweenUpdateChecks="0"/><AutomaticBackgroundTask/></UpdateSettings>
</AppInstaller>
"@ | Set-Content -LiteralPath "$folder/Exerfries.appinstaller" -Encoding utf8
if ($StageOnly) {
    Write-Warning 'Unsigned validation package. Do not publish.'
    Get-FileHash -LiteralPath $msix
    return
}
& "$tools/x64/signtool.exe" sign /sha1 $CertificateThumbprint /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 $msix
if ($LASTEXITCODE) { throw 'Signing failed' }
& "$tools/x64/signtool.exe" verify /pa $msix
if ($LASTEXITCODE) { throw 'Signature validation failed' }
$test = Start-Process -FilePath (Resolve-Path "$Payload/ExerfriesCounter.exe").Path -ArgumentList '--self-test' -WindowStyle Hidden -PassThru
if (!$test.WaitForExit(75000) -or $test.ExitCode) { throw 'Offline self-test failed' }
$release = Join-Path $PSScriptRoot "../output/windows/$Version"
New-Item -ItemType Directory -Path $release -Force | Out-Null
Copy-Item -LiteralPath $msix,"$folder/Exerfries.appinstaller" -Destination $release
Get-FileHash -LiteralPath "$release/$name"
