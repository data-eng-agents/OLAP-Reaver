<#
.SYNOPSIS
  Build and package OLAP Reaver release bundles on Windows MSVC.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/release-bundle.ps1 -Version v0.1.0
  powershell -ExecutionPolicy Bypass -File scripts/release-bundle.ps1 -Version v0.1.0 -IncludeTauri
#>
[CmdletBinding()]
param(
    [string]$Version = 'v0.1.0',
    [string]$Target = 'x86_64-pc-windows-msvc',
    [switch]$SkipServer,
    [switch]$SkipWeb,
    [switch]$IncludeTauri,
    [switch]$IncludePowerBiMez
)

$ErrorActionPreference = 'Stop'
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot '..')
$OutDir = Join-Path $RepoRoot 'dist/release'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

if (-not $SkipServer) {
    Push-Location $RepoRoot
    try {
        & powershell -ExecutionPolicy Bypass -File "$RepoRoot/scripts/cargo.ps1" build --release --target $Target -p rolap-server --features postgres
        if ($LASTEXITCODE -ne 0) { throw "rolap-server release build failed ($LASTEXITCODE)" }

        & powershell -ExecutionPolicy Bypass -File "$RepoRoot/scripts/cargo.ps1" build --release --target $Target -p rolap-cli --bin rolap
        if ($LASTEXITCODE -ne 0) { throw "rolap CLI release build failed ($LASTEXITCODE)" }

        & powershell -ExecutionPolicy Bypass -File "$RepoRoot/scripts/cargo.ps1" build --release --target $Target -p rolap-mcp --bin rolap-mcp-stdio
        if ($LASTEXITCODE -ne 0) { throw "rolap-mcp-stdio release build failed ($LASTEXITCODE)" }

        $pkg = "olap-reaver-server-$Version-$Target"
        $stage = Join-Path $OutDir $pkg
        if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
        New-Item -ItemType Directory -Force -Path "$stage/bin", "$stage/packaging/powerbi", "$stage/schemas/examples", "$stage/docs" | Out-Null

        Copy-Item "$RepoRoot/target/$Target/release/rolap-server.exe" "$stage/bin/"
        Copy-Item "$RepoRoot/target/$Target/release/rolap.exe" "$stage/bin/"
        Copy-Item "$RepoRoot/target/$Target/release/rolap-mcp-stdio.exe" "$stage/bin/"
        Copy-Item "$RepoRoot/packaging/install-windows-service.ps1", "$RepoRoot/packaging/rolap.toml.example" "$stage/packaging/"
        Copy-Item "$RepoRoot/packaging/powerbi/*" "$stage/packaging/powerbi/" -Recurse
        if ($IncludePowerBiMez -or (Test-Path "$RepoRoot/scripts/build-powerbi-mez.ps1")) {
            & powershell -ExecutionPolicy Bypass -File "$RepoRoot/scripts/build-powerbi-mez.ps1" -OutDir "$stage/packaging/powerbi/bin"
        }
        Copy-Item "$RepoRoot/schemas/examples/*.yaml" "$stage/schemas/examples/"
        Copy-Item "$RepoRoot/docs/DEPLOYMENT.md", "$RepoRoot/docs/CLI.md", "$RepoRoot/docs/LICENSING.md" "$stage/docs/"
        Copy-Item "$RepoRoot/LICENSE" "$stage/"

        $zipPath = Join-Path $OutDir "$pkg.zip"
        if (Test-Path $zipPath) { Remove-Item -Force $zipPath }
        Compress-Archive -Path $stage -DestinationPath $zipPath -Force
        Remove-Item -Recurse -Force $stage
    }
    finally {
        Pop-Location
    }
}

if (-not $SkipWeb) {
    $desktopApp = Join-Path $RepoRoot 'crates/rolap-desktop/apps/desktop'
    Push-Location $desktopApp
    try {
        npm ci
        if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
        npm test
        if ($LASTEXITCODE -ne 0) { throw "npm test failed" }
        npm run typecheck
        if ($LASTEXITCODE -ne 0) { throw "npm run typecheck failed" }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }
    }
    finally {
        Pop-Location
    }

    $webPkg = "olap-reaver-dashboard-web-$Version"
    $webStage = Join-Path $OutDir $webPkg
    if (Test-Path $webStage) { Remove-Item -Recurse -Force $webStage }
    New-Item -ItemType Directory -Force -Path "$webStage/dist" | Out-Null
    Copy-Item "$desktopApp/dist/*" "$webStage/dist/" -Recurse
    Copy-Item "$RepoRoot/docker/nginx.dashboard.conf" "$webStage/nginx.conf"
    Copy-Item "$RepoRoot/LICENSE" "$webStage/"

    $webZip = Join-Path $OutDir "$webPkg.zip"
    if (Test-Path $webZip) { Remove-Item -Force $webZip }
    Compress-Archive -Path $webStage -DestinationPath $webZip -Force
    Remove-Item -Recurse -Force $webStage
}

if ($IncludeTauri) {
    Push-Location (Join-Path $RepoRoot 'crates/rolap-desktop')
    try {
        npx --prefix apps/desktop tauri build --target $Target
        if ($LASTEXITCODE -ne 0) { throw "tauri build failed ($LASTEXITCODE)" }
    }
    finally {
        Pop-Location
    }

    $desktopOut = Join-Path $OutDir "desktop-$Target"
    New-Item -ItemType Directory -Force -Path $desktopOut | Out-Null
    Get-ChildItem "$RepoRoot/target/$Target/release/bundle" -Recurse -File |
        Where-Object { $_.Extension -in '.msi', '.exe', '.sig' } |
        Copy-Item -Destination $desktopOut -Force
}

$sums = Get-ChildItem $OutDir -Recurse -File |
    Where-Object { $_.Name -ne 'SHA256SUMS.txt' } |
    Sort-Object FullName |
    ForEach-Object {
        $hash = (Get-FileHash -Algorithm SHA256 -Path $_.FullName).Hash.ToLowerInvariant()
        $rel = $_.FullName.Substring($OutDir.Length + 1).Replace('\', '/')
        "$hash  $rel"
    }
$sums | Set-Content -Path (Join-Path $OutDir 'SHA256SUMS.txt') -Encoding Ascii

Write-Host "Release bundles written to $OutDir"
