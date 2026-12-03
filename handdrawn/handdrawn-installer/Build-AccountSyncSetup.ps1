param([string]$CompiledMain)

$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$common = Join-Path $project 'windows-handdrawn'
if (!$CompiledMain) { $CompiledMain = Join-Path $common 'account-sync-db-build\build' }
$compiled = (Resolve-Path -LiteralPath $CompiledMain).Path
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$sevenZip = Join-Path $env:ProgramFiles '7-Zip'
$payload = Join-Path $PSScriptRoot 'payload'
$base = Join-Path $payload 'base'
$seed = Join-Path $payload 'seed\apps\desktop\.peach-native'
$launcher = Join-Path $base 'CindyHanddrawn.exe'
$archive = Join-Path $PSScriptRoot 'account-sync.7z'
$setupSource = Join-Path $PSScriptRoot 'AccountSyncSetup.cs'
$setup = Join-Path $project 'Cindy-Handdrawn-0.1.157-AccountSync-Setup-x64.exe'

foreach ($name in 'profile.cjs','profile-transform.cjs') {
    Copy-Item -LiteralPath (Join-Path $common $name) -Destination $base
}
& $compiler /nologo /platform:x64 /target:winexe /optimize+ /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll "/win32icon:$base\peach.ico" "/out:$launcher" (Join-Path $PSScriptRoot 'Launcher.cs')
if ($LASTEXITCODE) { throw 'Could not build the handdrawn launcher' }

$archiveFiles = @(
    'base/CindyHanddrawn.exe','base/profile.cjs','base/profile-transform.cjs',
    'base/build-main.cjs','base/update.cjs','base/boot.cjs','base/notifications.cjs','base/stage.cjs','base/smoke.cjs',
    'seed/apps/desktop/.peach-native/launch/boot.cjs',
    'seed/apps/desktop/.peach-native/launch/handdrawn-account-sync.ready'
)
Copy-Item -LiteralPath (Join-Path $base 'boot.cjs') -Destination (Join-Path $seed 'launch\boot.cjs')
[IO.File]::WriteAllText((Join-Path $seed 'launch\handdrawn-account-sync.ready'),'1' + [Environment]::NewLine)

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

Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'handdrawn.7z') -Destination $archive -Force
Push-Location -LiteralPath $payload
try {
    & (Join-Path $sevenZip '7z.exe') u $archive -mx=1 -mmt=4 -bsp0 @archiveFiles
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
