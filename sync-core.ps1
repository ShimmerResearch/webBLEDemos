param(
    [string]$HostCoreRepoPath = "..\shimmer-host-core",
    # Build the wasm core and the TypeScript binding first (cargo + npm), as
    # build-local-sdk.ps1 does for the SDK. Without it, the script copies what
    # the checkout has already built.
    [switch]$Build,
    # Vendor from a checkout with uncommitted changes. The recorded commit
    # would then not describe the files, so the source file says so.
    [switch]$AllowDirty
)

$ErrorActionPreference = "Stop"

# Vendors host-core's built TypeScript binding and its .wasm into vendor-core/,
# which core/shimmer-core.js and the ported demos import. Same idea as
# sync-local-sdk.ps1 (a built copy, checked in, with a source file that says
# where it came from), for a different source:
#
#   core-source.json              the baseline commit and the file list with hashes
#   vendor-core/logandstream/     the binding's dist/*.js and the core's .wasm
#   shimmer-extension/vendor-core/logandstream/  the same binding, for the extension
#   vendor-core/traces/           the recorded Shimmer3R the demos' tests and
#                                 no-hardware mode answer from
#
# Everything this copies, the wasm above all, is the host-core library
# itself, built from a host-core commit. Never hand-copy.

$repoRoot = Resolve-Path (Split-Path -Parent $MyInvocation.MyCommand.Path)
$sourceConfigPath = Join-Path $repoRoot "core-source.json"
$vendorDir = Join-Path $repoRoot "vendor-core"

if (-not (Test-Path $sourceConfigPath)) {
    throw "Host-core source config not found: $sourceConfigPath"
}
$sourceConfig = Get-Content $sourceConfigPath -Raw | ConvertFrom-Json
if ($sourceConfig.sourceMode -ne "local-repo") {
    throw "Unsupported sourceMode '$($sourceConfig.sourceMode)' in core-source.json. Supported: local-repo"
}

$coreRoot = if ([System.IO.Path]::IsPathRooted($HostCoreRepoPath)) {
    Resolve-Path $HostCoreRepoPath
} else {
    Resolve-Path (Join-Path $repoRoot $HostCoreRepoPath)
}
$tsDir = Join-Path $coreRoot "bindings\typescript"
if (-not (Test-Path (Join-Path $tsDir "package.json"))) {
    throw "Could not find bindings/typescript/package.json in host-core path: $coreRoot"
}

if ($Build) {
    Push-Location $coreRoot
    try {
        cargo build --release --target wasm32-unknown-unknown
        if ($LASTEXITCODE -ne 0) { throw "cargo build failed with exit code $LASTEXITCODE" }
    } finally { Pop-Location }
    Push-Location $tsDir
    try {
        if (-not (Test-Path "node_modules")) {
            npm install
            if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }
        }
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE" }
    } finally { Pop-Location }
}

$commit = (git -C $coreRoot rev-parse HEAD).Trim()
$branch = (git -C $coreRoot name-rev --name-only HEAD).Trim()
$dirty = [bool](git -C $coreRoot status --porcelain --untracked-files=no)
if ($dirty -and -not $AllowDirty) {
    throw "The host-core checkout has uncommitted changes, so no commit describes it. Commit them, or pass -AllowDirty."
}

$distDir = Join-Path $tsDir "dist"
$wasmSrc = Join-Path $coreRoot "target\wasm32-unknown-unknown\release\shimmer_logandstream.wasm"
if (-not (Test-Path $distDir)) { throw "Binding build not found: $distDir (run with -Build)" }
if (-not (Test-Path $wasmSrc)) { throw "Core build not found: $wasmSrc (run with -Build)" }

# Source -> destination (relative to vendor-core/). Verbatim copies.
$copies = [System.Collections.Generic.List[object]]::new()
function Add-Copy([string]$from, [string]$to) {
    if (-not (Test-Path $from)) { throw "Missing host-core artifact: $from" }
    $copies.Add([pscustomobject]@{ From = $from; To = $to })
}

foreach ($f in Get-ChildItem $distDir -Filter "*.js") {
    Add-Copy $f.FullName "logandstream/$($f.Name)"
}
Add-Copy $wasmSrc "logandstream/shimmer_logandstream.wasm"
Add-Copy (Join-Path $coreRoot "conformance\traces\shimmer3r_session.trace") "traces/shimmer3r_session.trace"

# Start clean, so a file host-core dropped does not stay.
foreach ($d in @("logandstream", "traces")) {
    $p = Join-Path $vendorDir $d
    if (Test-Path $p) { Remove-Item $p -Recurse -Force }
}

$utf8 = New-Object System.Text.UTF8Encoding($false)
$entries = foreach ($c in $copies) {
    $dst = Join-Path $vendorDir ($c.To -replace '/', '\')
    New-Item -ItemType Directory -Path (Split-Path -Parent $dst) -Force | Out-Null
    Copy-Item -Path $c.From -Destination $dst -Force
    [pscustomobject]@{
        path   = $c.To
        bytes  = (Get-Item $dst).Length
        sha256 = (Get-FileHash $dst -Algorithm SHA256).Hash.ToLowerInvariant()
    }
}

# The Shimmer Companion extension is loaded from its own folder (Load unpacked, the store ZIP), so
# it carries a verbatim copy of the binding: the same bytes as vendor-core/logandstream/.
$extensionCopy = Join-Path $repoRoot "shimmer-extension\vendor-core\logandstream"
if (Test-Path $extensionCopy) { Remove-Item $extensionCopy -Recurse -Force }
New-Item -ItemType Directory -Path $extensionCopy -Force | Out-Null
Copy-Item -Path (Join-Path $vendorDir "logandstream\*") -Destination $extensionCopy -Force

$toolchain = (Select-String -Path (Join-Path $coreRoot "rust-toolchain.toml") -Pattern 'channel\s*=\s*"([^"]+)"').Matches[0].Groups[1].Value
$sourceConfig | Add-Member -NotePropertyName commit -NotePropertyValue $commit -Force
$sourceConfig | Add-Member -NotePropertyName branch -NotePropertyValue $branch -Force
$sourceConfig | Add-Member -NotePropertyName dirty -NotePropertyValue $dirty -Force
$sourceConfig | Add-Member -NotePropertyName rustToolchain -NotePropertyValue $toolchain -Force
$sourceConfig | Add-Member -NotePropertyName files -NotePropertyValue @($entries) -Force
$json = ($sourceConfig | ConvertTo-Json -Depth 6) -replace '":  ', '": ' -replace "`r`n", "`n"
[System.IO.File]::WriteAllText($sourceConfigPath, $json + "`n", $utf8)

Write-Host "Synced host-core $commit ($($entries.Count) files) to '$vendorDir'. Stamped core-source.json."
if ($dirty) { Write-Warning "The checkout was dirty: core-source.json says dirty=true." }
