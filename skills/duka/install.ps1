$ErrorActionPreference = 'Stop'
$version = 'v0.6.1'
$arch = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
if ($arch -ne 'x64') { throw 'Windows requires x64' }
$asset = "duka-win32-$arch.tar.gz"
$root = Join-Path $env:LOCALAPPDATA 'duka'
$target = Join-Path $root $version
$exe = Join-Path $target 'duka.cmd'
if (!(Test-Path $exe)) {
  $tmp = Join-Path $root ([guid]::NewGuid().ToString())
  $stage = Join-Path $tmp 'engine'
  New-Item -ItemType Directory -Force -Path $stage | Out-Null
  try {
    if ($env:DUKA_PACKAGES) {
      foreach ($file in $asset,"$asset.sha256") { Copy-Item -LiteralPath (Join-Path $env:DUKA_PACKAGES $file) -Destination $tmp }
    } else {
      $url = "https://github.com/Sirkyomi/duka/releases/download/$version"
      foreach ($file in "$asset.sha256", $asset) {
        Invoke-WebRequest -UseBasicParsing -Uri "$url/$file" -OutFile (Join-Path $tmp $file)
      }
    }
    $archive = Join-Path $tmp $asset
    $expected = ((Get-Content "$archive.sha256" -Raw) -split '\s+')[0]
    if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $expected) { throw 'Checksum mismatch' }
    tar -xzf $archive -C $stage
    if ($LASTEXITCODE) { throw 'Extraction failed' }
    Push-Location $tmp
    try {
      & (Join-Path $stage 'duka.cmd') init | Out-Null
      if ($LASTEXITCODE) { throw 'Engine test failed' }
    } finally { Pop-Location }
    if (Test-Path $target) { throw 'Incomplete installation' }
    Move-Item $stage $target
  } finally { Remove-Item -LiteralPath $tmp -Recurse -Force }
}
& $exe init
if ($LASTEXITCODE) { throw 'Project initialization failed' }
