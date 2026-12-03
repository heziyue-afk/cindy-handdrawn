param([Parameter(Mandatory=$true)][string]$Repository)
$ErrorActionPreference='Stop'
$qa=Join-Path $env:TEMP ("CindyHanddrawnQA-"+[guid]::NewGuid().ToString('N'))
$themeSource=Join-Path $env:USERPROFILE '.cindy/themes'
$icon=Join-Path $env:LOCALAPPDATA 'Programs/CindyHanddrawn/peach.png'
$desk=Join-Path $Repository 'apps/desktop'
$version=(Get-Content "$desk/package.json" -Raw|ConvertFrom-Json).version
foreach($d in 'profile','AppData/Roaming','AppData/Local','.cindy'){[void][IO.Directory]::CreateDirectory((Join-Path $qa $d))}
Copy-Item -LiteralPath $themeSource -Destination "$qa/.cindy/themes" -Recurse
Copy-Item -LiteralPath $icon -Destination "$qa/peach.png"
$env:CINDY_HANDDRAWN_QA='1'
$env:CINDY_HANDDRAWN_PROFILE_MODE='independent'
Remove-Item Env:CINDY_HANDDRAWN_VIEW_DATA_DIR -ErrorAction SilentlyContinue
$env:USERPROFILE=$qa
$env:APPDATA="$qa/AppData/Roaming"
$env:LOCALAPPDATA="$qa/AppData/Local"
$env:CINDY_HANDDRAWN_RECEIPT="$qa/ready.json"
$env:CINDY_HANDDRAWN_ICON="$qa/peach.png"
$env:CINDY_AUTH_REGION='cn'
$env:VITE_CINDY_AUTH_REGION='cn'
$env:XDT_USER_DATA_DIR="$qa/profile"
$env:XDT_ISOLATED='1'
$env:XDT_ISOLATED_NAME='peach-test'
$env:XDT_DESKTOP_DEV_MODE='remote'
$env:XDT_SCHEDULER_PASSIVE='1'
$env:XDT_DISABLE_GLOBAL_SHORTCUTS='1'
$env:XDT_ENDPOINT_MANIFEST_FILE=Join-Path $Repository 'config/endpoint.json'
$electron=Join-Path $Repository 'node_modules/electron/dist/electron.exe'
$p=Start-Process -FilePath $electron -ArgumentList ('"'+(Join-Path $desk '.peach-native/launch')+'" --isolated=peach-test') -WorkingDirectory $desk -NoNewWindow -PassThru -RedirectStandardError "$qa/launch.log" -RedirectStandardOutput "$qa/stdout.log"
try{
 for($i=0;$i -lt 120 -and !$p.HasExited;$i++){
  if(Test-Path "$qa/ready.json"){
   try{$rec=Get-Content "$qa/ready.json" -Raw | ConvertFrom-Json}catch{$rec=$null}
   if($rec.pid -eq $p.Id -and $rec.version -eq $version -and $rec.visible -and $rec.hand -and $rec.theme -in 'd92864b9fa92b515766d7a49ef9844d2-local','4b7d8f5592caeec44acbf155adabade0-local'){
    Write-Output ("Handdrawn window verified: "+($rec|ConvertTo-Json -Compress))
    return
   }
  }
  Start-Sleep -Seconds 1
 }
 throw "Window verification failed. See $qa/launch.log"
}finally{if(!$p.HasExited){$p.Kill();$p.WaitForExit()}}
