<#
.SYNOPSIS
    Build the unified OLAP Reaver documentation portal (mdBook + cargo doc / rustdoc).
.DESCRIPTION
    1. Verifies docs/book.toml and internal markdown links via scripts/check-docs.mjs.
    2. Runs `mdbook build docs` into `target/book/`.
    3. Runs `cargo doc --workspace --no-deps --exclude rolap-test-harness` using the
       repository MSVC environment (`scripts/cargo.ps1`) and copies `target/doc/` into
       `target/book/api/`.
#>
param(
    [switch]$Open,
    [switch]$SkipRustdoc
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $repoRoot

try {
    if (Get-Command node -ErrorAction SilentlyContinue) {
        Write-Host "[docs] Checking docs structure and links..."
        node scripts/check-docs.mjs
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }

    if (-not (Get-Command mdbook -ErrorAction SilentlyContinue)) {
        Write-Error "mdbook is not installed. Install it via: cargo install mdbook --locked"
    }

    Write-Host "[docs] Building mdBook into target/book..."
    mdbook build docs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    if (-not $SkipRustdoc) {
        Write-Host "[docs] Building workspace API docs via cargo doc..."
        & "$PSScriptRoot\cargo.ps1" doc --workspace --no-deps --exclude rolap-test-harness
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

        $apiDest = Join-Path $repoRoot "target\book\api"
        if (Test-Path $apiDest) {
            Remove-Item -Recurse -Force $apiDest
        }
        Copy-Item -Recurse -Force (Join-Path $repoRoot "target\doc") $apiDest
        Write-Host "[docs] Copied rustdoc output to target/book/api/"
    }

    $entry = Join-Path $repoRoot "target\book\index.html"
    Write-Host "[docs] Documentation ready at $entry"
    if ($Open -and (Test-Path $entry)) {
        Start-Process $entry
    }
}
finally {
    Pop-Location
}
