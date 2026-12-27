param(
  [string]$Version = "",
  [string]$OutDir = "store\dist",
  [switch]$SkipBuild,
  [string]$SignCert = "",
  [string]$SignPassword = ""
)

$ErrorActionPreference = "Stop"

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Push-Location $repoRoot

try {
  if ([string]::IsNullOrWhiteSpace($Version)) {
    $tauriConf = Get-Content "src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json
    $Version = $tauriConf.version
  }

  # MSIX strictly requires a 4-part version: Major.Minor.Build.Revision
  $parts = $Version.Split('.')
  if ($parts.Count -eq 3) {
    $msixVersion = "$Version.0"
  } elseif ($parts.Count -eq 4) {
    $msixVersion = $Version
  } else {
    throw "Unsupported version format '$Version'. Expected Major.Minor.Patch (e.g. 26.12.53)."
  }

  $identityName = if (-not [string]::IsNullOrWhiteSpace($env:MS_STORE_IDENTITY_NAME)) {
    $env:MS_STORE_IDENTITY_NAME.Trim()
  } else {
    "StudioSeratus.ArchRadio"
  }

  $publisher = if (-not [string]::IsNullOrWhiteSpace($env:MS_STORE_PUBLISHER)) {
    $env:MS_STORE_PUBLISHER.Trim()
  } else {
    "CN=13FE1C94-6282-488D-91B2-AF1B1E323E09"
  }

  $publisherDisplay = if (-not [string]::IsNullOrWhiteSpace($env:MS_STORE_PUBLISHER_DISPLAY)) {
    $env:MS_STORE_PUBLISHER_DISPLAY.Trim()
  } else {
    "Studio Seratus"
  }

  if (-not $SkipBuild) {
    Write-Host "==> Building Arch Radio Store binary (--features store)..."
    & npx.cmd tauri build --no-bundle --features store --verbose
    if ($LASTEXITCODE -ne 0) {
      throw "Tauri Store build failed with exit code $LASTEXITCODE"
    }
  }

  $exePath = Join-Path $repoRoot "src-tauri\target\release\archradio.exe"
  if (-not (Test-Path $exePath)) {
    throw "Store executable not found at $exePath"
  }

  $stageRoot = Join-Path $repoRoot "store\msix-staging"
  if (Test-Path $stageRoot) {
    Remove-Item -Recurse -Force $stageRoot
  }

  $assetsDir = Join-Path $stageRoot "Assets"
  $iconsDir = Join-Path $stageRoot "icons"
  New-Item -ItemType Directory -Force -Path $assetsDir | Out-Null
  New-Item -ItemType Directory -Force -Path $iconsDir | Out-Null

  # Copy executable
  Copy-Item $exePath (Join-Path $stageRoot "archradio.exe")

  # Copy runtime tray & app icons (mirrors tauri.conf.json bundle.resources = ["icons/*"])
  $srcIcons = Join-Path $repoRoot "src-tauri\icons"
  Get-ChildItem -Path $srcIcons -File | ForEach-Object {
    Copy-Item $_.FullName (Join-Path $iconsDir $_.Name)
  }

  # Copy MSIX Store visual assets
  $storeAssets = @(
    "StoreLogo.png",
    "Square44x44Logo.png",
    "Square71x71Logo.png",
    "Square150x150Logo.png",
    "Square310x310Logo.png"
  )
  foreach ($asset in $storeAssets) {
    $srcAsset = Join-Path $srcIcons $asset
    if (-not (Test-Path $srcAsset)) {
      throw "Required MSIX asset missing: $srcAsset"
    }
    Copy-Item $srcAsset (Join-Path $assetsDir $asset)
  }

  # Render AppxManifest.xml
  $manifestTemplate = Get-Content (Join-Path $PSScriptRoot "AppxManifest.xml") -Raw
  $escapeXml = {
    param([string]$s)
    [System.Security.SecurityElement]::Escape($s)
  }
  $manifestContent = $manifestTemplate `
    -replace "__IDENTITY_NAME__", (& $escapeXml $identityName) `
    -replace "__PUBLISHER__", (& $escapeXml $publisher) `
    -replace "__PUBLISHER_DISPLAY__", (& $escapeXml $publisherDisplay) `
    -replace "__VERSION__", (& $escapeXml $msixVersion)

  $manifestOut = Join-Path $stageRoot "AppxManifest.xml"
  [System.IO.File]::WriteAllText($manifestOut, $manifestContent, [System.Text.UTF8Encoding]::new($false))

  # Locate makeappx.exe from Windows 10/11 SDK
  $makeappx = Get-Command makeappx.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
  if (-not $makeappx) {
    $sdkBins = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin\*\x64\makeappx.exe" -ErrorAction SilentlyContinue |
      Sort-Object FullName -Descending |
      Select-Object -First 1
    if ($sdkBins) {
      $makeappx = $sdkBins.FullName
    }
  }
  if (-not $makeappx) {
    throw "makeappx.exe not found. Install the Windows 10/11 SDK to package .msix."
  }

  $resolvedOutDir = if ([System.IO.Path]::IsPathRooted($OutDir)) { $OutDir } else { Join-Path $repoRoot $OutDir }
  New-Item -ItemType Directory -Force -Path $resolvedOutDir | Out-Null

  $msixName = "Arch-Radio-v$Version-Store-x64.msix"
  $msixPath = Join-Path $resolvedOutDir $msixName

  Write-Host "==> Packaging $msixName using $makeappx..."
  & $makeappx pack /d $stageRoot /p $msixPath /o
  if ($LASTEXITCODE -ne 0) {
    throw "makeappx pack failed with exit code $LASTEXITCODE"
  }

  # Optional local sideload signing (Microsoft Store signs submissions automatically)
  if (-not [string]::IsNullOrWhiteSpace($SignCert)) {
    $signtool = Get-Command signtool.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
    if (-not $signtool) {
      $sdkSign = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin\*\x64\signtool.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending |
        Select-Object -First 1
      if ($sdkSign) { $signtool = $sdkSign.FullName }
    }
    if (-not $signtool) {
      throw "signtool.exe not found for signing."
    }
    Write-Host "==> Signing $msixName for local sideload testing..."
    $signArgs = @("sign", "/fd", "SHA256", "/f", $SignCert)
    if (-not [string]::IsNullOrWhiteSpace($SignPassword)) {
      $signArgs += @("/p", $SignPassword)
    }
    $signArgs += $msixPath
    & $signtool @signArgs
    if ($LASTEXITCODE -ne 0) {
      throw "signtool failed with exit code $LASTEXITCODE"
    }
  }

  Write-Host "==> MSIX ready: $msixPath"
  Write-Host "    Identity: $identityName | Publisher: $publisher | Version: $msixVersion"
}
finally {
  Pop-Location
}
