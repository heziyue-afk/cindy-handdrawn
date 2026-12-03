param(
    [Parameter(Mandatory=$true)][string]$PreparedRepository,
    [string]$CompiledMain,
    [string]$BuildRoot = $PSScriptRoot,
    [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$common = Join-Path $project 'windows-handdrawn'
if (!$CompiledMain) { $CompiledMain = Join-Path $common 'account-sync-db-build\build' }
$compiled = (Resolve-Path -LiteralPath $CompiledMain).Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$sevenZip = Join-Path $env:ProgramFiles '7-Zip'
$payload = Join-Path $BuildRoot 'payload'
$base = Join-Path $payload 'base'
$seed = Join-Path $payload 'seed\apps\desktop\.peach-native'
$launcher = Join-Path $base 'CindyHanddrawn.exe'
$archive = Join-Path $BuildRoot 'account-sync-r2.7z'
$setupSource = Join-Path $BuildRoot 'AccountSyncSetup.cs'
if (!$OutputDirectory) { $OutputDirectory = $project }
$setup = Join-Path $OutputDirectory 'Cindy-Handdrawn-0.1.157-r2-Setup-x64.exe'
$prepared = (Resolve-Path -LiteralPath $PreparedRepository).Path
$desktop = Join-Path $prepared 'apps/desktop'
if ((Get-Content -LiteralPath "$desktop/package.json" -Raw | ConvertFrom-Json).version -ne '0.1.157') { throw 'Seed version mismatch' }
$renderer = Join-Path $desktop '.peach-native/renderer/main_window'
foreach ($pattern in 'cindy-portrait-*','cindy-portrait-cutout-*') {
    if (!(Get-ChildItem "$renderer/assets/$pattern.png" -File)) { throw "Missing branded renderer asset: $pattern" }
}
$rgDir = Join-Path $payload 'seed/apps/ripgrep-bin/win32-x64'
[void][IO.Directory]::CreateDirectory($rgDir)
Copy-Item -LiteralPath "$prepared/apps/ripgrep-bin/win32-x64/rg.exe" -Destination $rgDir -Force
Copy-Item -Path "$renderer/*" -Destination "$seed/renderer/main_window" -Recurse -Force
foreach ($file in 'avatar-assets.cjs','signature/cindy-portrait.png','signature/cindy-portrait-cutout.png') {
    Copy-Item -LiteralPath (Join-Path $common $file) -Destination (Join-Path $base $file) -Force
}
foreach ($file in 'build-main.cjs','build-renderer.cjs','update.cjs','stage.cjs','smoke.cjs','notifications.cjs','boot.cjs') {
    $source = (Resolve-Path -LiteralPath "$PSScriptRoot/payload/base/$file").Path
    if ($source -ne (Join-Path $base $file)) { Copy-Item -LiteralPath $source -Destination $base -Force }
}

foreach ($name in 'profile.cjs','profile-transform.cjs') {
    Copy-Item -LiteralPath (Join-Path $common $name) -Destination $base
}
& $compiler /nologo /platform:x64 /target:winexe /optimize+ /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll "/win32icon:$base\peach.ico" "/out:$launcher" (Join-Path $PSScriptRoot 'Launcher.cs')
if ($LASTEXITCODE) { throw 'Could not build the handdrawn launcher' }

$archiveFiles = @(
    'seed/apps/ripgrep-bin/win32-x64/rg.exe','seed/apps/desktop/.peach-native/renderer/main_window',
    'base/avatar-assets.cjs','base/build-renderer.cjs','base/signature/cindy-portrait.png','base/signature/cindy-portrait-cutout.png',
    'seed/apps/desktop/.peach-native/launch/handdrawn-startup-r2.ready','base/CindyHanddrawn.exe','base/profile.cjs','base/profile-transform.cjs',
    'base/build-main.cjs','base/update.cjs','base/boot.cjs','base/notifications.cjs','base/stage.cjs','base/smoke.cjs',
    'seed/apps/desktop/.peach-native/launch/boot.cjs',
    'seed/apps/desktop/.peach-native/launch/handdrawn-account-sync.ready'
)
Copy-Item -LiteralPath (Join-Path $base 'boot.cjs') -Destination (Join-Path $seed 'launch\boot.cjs')
[IO.File]::WriteAllText((Join-Path $seed 'launch\handdrawn-account-sync.ready'),'1' + [Environment]::NewLine)

[IO.File]::WriteAllText((Join-Path $seed 'launch/handdrawn-startup-r2.ready'), '2')
foreach ($entry in Get-ChildItem -LiteralPath $compiled -File -Recurse) {
    $relative = $entry.FullName.Substring($compiled.Length + 1)
    if ($relative -eq 'index.js') { $relative = 'account-sync-index.js' }
    $destination = Join-Path $seed "build\$relative"
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $destination))
    if (Test-Path -LiteralPath $destination) {
        if ((Get-FileHash -LiteralPath $entry.FullName).Hash -ne (Get-FileHash -LiteralPath $destination).Hash -and $relative -ne 'account-sync-index.js') {
            throw "Existing build file has different content: $relative"
        }
    } else {
        Copy-Item -LiteralPath $entry.FullName -Destination $destination
    }
    if ($relative -eq 'account-sync-index.js') { Copy-Item -LiteralPath $entry.FullName -Destination $destination -Force }
    $archiveFiles += 'seed/apps/desktop/.peach-native/build/' + $relative.Replace('\','/')
}

Copy-Item -LiteralPath (Join-Path $BuildRoot 'handdrawn.7z') -Destination $archive -Force
Push-Location -LiteralPath $payload
try {
    & (Join-Path $sevenZip '7z.exe') u $archive -up1q1r2x2y2z2w2 -mx=1 -mmt=4 -bsp0 @archiveFiles
    if ($LASTEXITCODE) { throw 'Could not update the installation archive' }
} finally {
    Pop-Location
}
$hash = (Get-FileHash -LiteralPath $archive).Hash.ToLowerInvariant()
$template = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'Setup.template.cs'))
[IO.File]::WriteAllText($setupSource,$template.Replace('@@DIGEST@@',$hash),[Text.UTF8Encoding]::new($true))
& $compiler /nologo /platform:x64 /target:winexe /optimize+ /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:Microsoft.CSharp.dll "/win32icon:$base\peach.ico" "/resource:$archive,payload" "/resource:$sevenZip\7z.exe,extractor" "/resource:$sevenZip\7z.dll,extractorLib" "/out:$setup" $setupSource
if ($LASTEXITCODE) { throw 'Could not build the installer' }
Get-Item -LiteralPath $setup | Select-Object FullName,Length
