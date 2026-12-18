[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)]
    [string]$VaultPath,

    [string]$ConfigFolder = '.obsidian',

    [switch]$SkipBuild,

    [switch]$Reload
)

& (Join-Path $PSScriptRoot '../install-plugin.ps1') -PluginFolder $PSScriptRoot @PSBoundParameters
