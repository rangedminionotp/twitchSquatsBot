# Run on the Windows account holding the private document encryption certificate.
param([Parameter(Mandatory)][string]$Path)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security.Cryptography.Pkcs
$envelope = [System.Security.Cryptography.Pkcs.EnvelopedCms]::new()
$envelope.Decode([System.IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $Path).Path))
$envelope.Decrypt()
[System.Text.Encoding]::UTF8.GetString($envelope.ContentInfo.Content)
