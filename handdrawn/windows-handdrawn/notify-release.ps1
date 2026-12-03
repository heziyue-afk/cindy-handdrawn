[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Repository,
    [int]$OwnerProcessId
)
$ErrorActionPreference = 'Stop'
$profileDir = Join-Path $env:APPDATA 'Cindy-dev2-peach-pencil'
$noticeDir = Join-Path $profileDir 'updates\handdrawn-notices'
[void][IO.Directory]::CreateDirectory($noticeDir)
$appId = 'Cindy.Handdrawn.Desktop'
function Read-JsonFile([string]$Path) {
    if ([IO.File]::Exists($Path)) {
        return ([IO.File]::ReadAllText($Path) | ConvertFrom-Json)
    }
}
function Write-State([string]$Name, $Value) {
    $path = Join-Path $noticeDir $Name
    $temp = $path + '.' + $PID + '.tmp'
    [IO.File]::WriteAllText($temp, ($Value | ConvertTo-Json -Compress))
    if ([IO.File]::Exists($path)) { [IO.File]::Replace($temp, $path, "$path.previous") }
    else { [IO.File]::Move($temp, $path) }
}
function Check-Release {
    $guard = $null
    try {
        try { $guard = [IO.File]::Open((Join-Path $noticeDir 'check.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
        catch [IO.IOException] { return }
        $settings = Read-JsonFile (Join-Path $profileDir 'update-channel-settings.json')
        $canary = Read-JsonFile (Join-Path $profileDir 'canary-flag.json')
        $beta = $settings.enableBeta
        if ($null -eq $beta) { $beta = $settings.orgDefaultEnableBeta }
        $suffix = if ($canary.canary -eq $true) { '-canary' } elseif ($beta -eq $true) { '-beta' } else { '' }
        $current = (Read-JsonFile (Join-Path $Repository 'apps\desktop\package.json')).version
        $cdn = (Read-JsonFile (Join-Path $Repository 'config\endpoint.json')).cdnBaseUrl.TrimEnd('/')
        if (([uri]$cdn).Scheme -ne 'https') { throw 'Invalid release URL' }
        $manifest = Invoke-RestMethod -Uri "$cdn/manifest-win32-x64$suffix.json" -TimeoutSec 30 -Headers @{'Cache-Control'='no-cache'}
        $latest = $manifest.app.version
        if ($latest -notmatch '^\d+\.\d+\.\d+$' -or $current -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid release version' }
        $result = 'current'
        if ([version]$latest -gt [version]$current) {
            $previous = Read-JsonFile (Join-Path $noticeDir 'notified.json')
            $key = "$suffix/$latest"
            if ($previous.key -eq $key) { $result = 'already-notified' }
            else {
                $manager = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime]
                $notifier = $manager::CreateToastNotifier($appId)
                if ($notifier.Setting.ToString() -ne 'Enabled') { throw "Windows notification setting: $($notifier.Setting)" }
                $xml = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType=WindowsRuntime]::new()
                $xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>Cindy 官方已发布 $latest</text><text>手绘版当前为 $current。新版将在手绘外观验证通过后，于下次启动时生效。</text></binding></visual></toast>")
                $toast = [Windows.UI.Notifications.ToastNotification, Windows.UI.Notifications, ContentType=WindowsRuntime]::new($xml)
                $toast.Tag = 'release'
                $toast.Group = 'handdrawn'
                $notifier.Show($toast)
                Write-State 'notified.json' @{key=$key; time=[DateTimeOffset]::Now.ToString('o')}
                $result = 'notified'
            }
        }
        if ([version]$latest -gt [version]$current) {
            $channel = if ($suffix) { $suffix.TrimStart('-') } else { 'release' }
            $job = Join-Path $PSScriptRoot 'update-ready.ps1'
            & (Join-Path $PSHOME 'powershell.exe') -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File $job -ReleaseVersion $latest -Channel $channel
            if ($LASTEXITCODE) { throw 'Handdrawn update deferred. See update-result.txt' }
        }
        Write-State 'check.json' @{current=$current; latest=$latest; channel=$suffix; result=$result; time=[DateTimeOffset]::Now.ToString('o')}
    } finally { if ($guard) { $guard.Dispose() } }
}
$owner = if ($OwnerProcessId) { [Diagnostics.Process]::GetProcessById($OwnerProcessId) }
do {
    try { Check-Release }
    catch {
        Write-State 'check.json' @{error=$_.Exception.Message; time=[DateTimeOffset]::Now.ToString('o')}
        if (!$owner) { throw }
    }
} while ($owner -and !$owner.WaitForExit(3600000))