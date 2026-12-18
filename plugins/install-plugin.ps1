[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)]
    [string]$PluginFolder,

    [Parameter(Mandatory)]
    [string]$VaultPath,

    [string]$ConfigFolder = '.obsidian',

    [switch]$SkipBuild,

    [switch]$Reload
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $VaultPath -PathType Container)) {
    throw "Vault folder not found: $VaultPath"
}

if ([string]::IsNullOrWhiteSpace($ConfigFolder) -or $ConfigFolder -in '.', '..' -or
    $ConfigFolder.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0) {
    throw 'ConfigFolder must be the name of a folder inside the vault.'
}

$vault = (Resolve-Path -LiteralPath $VaultPath).ProviderPath
$config = Join-Path $vault $ConfigFolder
if (-not (Test-Path -LiteralPath $config -PathType Container)) {
    throw "Obsidian configuration folder not found: $config. Open the vault in Obsidian first or specify -ConfigFolder."
}

$manifest = Get-Content -LiteralPath (Join-Path $PluginFolder 'manifest.json') -Raw | ConvertFrom-Json
if ($manifest.id -notmatch '^[a-z0-9-]+$' -or $manifest.id -ne (Split-Path -Leaf $PluginFolder)) {
    throw 'The manifest ID must match the plugin folder name.'
}

$destination = Join-Path (Join-Path $config 'plugins') $manifest.id
if (-not $PSCmdlet.ShouldProcess($destination, "Install $($manifest.name)")) {
    return
}

if ($Reload) {
    $cliName = if ([Environment]::OSVersion.Platform -eq 'Win32NT') { 'Obsidian.com' } else { 'obsidian' }
    $obsidianCli = Get-Command -Name $cliName -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if (-not $obsidianCli) {
        throw 'Obsidian CLI was not found. Register it in Settings > General > Command line interface, then open a new terminal.'
    }
}

if (-not $SkipBuild) {
    $npm = Get-Command -Name npm.cmd, npm -CommandType Application -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if (-not $npm) {
        throw 'Install Node.js with npm, or use -SkipBuild if you already have a built main.js.'
    }

    Push-Location -LiteralPath $PluginFolder
    try {
        & $npm.Source ci
        if ($LASTEXITCODE -ne 0) { throw "npm ci failed (exit code $LASTEXITCODE)." }

        & $npm.Source run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed (exit code $LASTEXITCODE)." }
    } finally {
        Pop-Location
    }
}

$assets = 'main.js', 'styles.css', 'manifest.json'
$previousAssets = @{}
foreach ($asset in $assets) {
    if (-not (Test-Path -LiteralPath (Join-Path $PluginFolder $asset) -PathType Leaf)) {
        throw "Missing $asset in $PluginFolder. Install again with the build enabled."
    }
    $target = Join-Path $destination $asset
    if ([IO.Directory]::Exists($target)) {
        throw "Expected a file at $target, but found a folder."
    }
    if ([IO.File]::Exists($target)) {
        $previousAssets[$asset] = [IO.File]::ReadAllBytes($target)
    }
}

$null = [IO.Directory]::CreateDirectory($destination)
$attempted = @()
try {
    foreach ($asset in $assets) {
        $attempted += $asset
        [IO.File]::Copy((Join-Path $PluginFolder $asset), (Join-Path $destination $asset), $true)
    }
} catch {
    foreach ($asset in $attempted) {
        $target = Join-Path $destination $asset
        try {
            if ($previousAssets.ContainsKey($asset)) {
                [IO.File]::WriteAllBytes($target, $previousAssets[$asset])
            } else {
                [IO.File]::Delete($target)
            }
        } catch {
            Write-Warning "Could not restore $target. Rerun the installer after resolving the file access error."
        }
    }
    throw
}

Write-Output "Installed $($manifest.name) to $destination"
if ($Reload) {
    Push-Location -LiteralPath $vault
    try {
        & $obsidianCli.Source 'plugin:reload' "id=$($manifest.id)"
        if ($LASTEXITCODE -ne 0) {
            throw "Installed the plugin files, but Obsidian CLI could not reload $($manifest.name) (exit code $LASTEXITCODE)."
        }
    } finally {
        Pop-Location
    }
} else {
    Write-Output "Reload Obsidian, then enable $($manifest.name) under Settings > Community plugins."
}
