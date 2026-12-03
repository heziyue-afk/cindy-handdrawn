[CmdletBinding()]
param([switch]$PrepareOnly,[switch]$RestartRunner,[switch]$SkipDeps,[string]$ReleaseVersion,[ValidateSet('release','beta','canary')][string]$Channel='release')
$ErrorActionPreference='Stop'
$seed=Join-Path $PSScriptRoot 'client-source'
$bin=Join-Path $seed '.git/build-bin'
$env:PATH="$bin;$env:PATH"
$node=Join-Path $bin 'node.exe'
$pnpm=Join-Path $bin 'pnpm.cmd'
$store=Join-Path $PSScriptRoot 'peach-releases'
[void][IO.Directory]::CreateDirectory($store)
$state=Join-Path $store 'active.json'
$active=$seed
if(Test-Path $state){
  $saved=Get-Content -Raw -Encoding UTF8 $state | ConvertFrom-Json
  if($saved.folder -match '^v[0-9.]+-[0-9a-f]{8}$' -and (Test-Path (Join-Path $store "$($saved.folder)/apps/desktop/package.json"))){$active=Join-Path $store $saved.folder}
}
function Run($exe,[string[]]$argv){
  & $exe @argv
  if($LASTEXITCODE -ne 0){throw "$([IO.Path]::GetFileName($exe)) failed ($LASTEXITCODE)"}
}
$lock=$null
try{
  $lock=[IO.File]::Open((Join-Path $store 'update.lock'),'OpenOrCreate','ReadWrite','None')
  $official=Join-Path $env:ProgramFiles 'Cindy/Cindy.exe'
  $ver=if($ReleaseVersion){$ReleaseVersion}else{([Diagnostics.FileVersionInfo]::GetVersionInfo($official)).ProductVersion}
  if($ver -notmatch '^\d+\.\d+\.\d+$'){throw 'Unknown installed Cindy version'}
  $running=(Get-Content -Raw (Join-Path $active 'apps/desktop/package.json') | ConvertFrom-Json).version
  if([version]$ver -gt [version]$running){
    $tag="v$ver";$upstream='https://github.com/makecindy/cindy.git'
    if($Channel -ne 'release'){$tag+="-$Channel"}
    $refs=@(& git ls-remote --tags --refs $upstream "refs/tags/$tag")
    if($LASTEXITCODE -or !$refs){throw "No published source tag for $tag"}
    $folder="v$ver-"+([guid]::NewGuid().ToString('N').Substring(0,8))
    $stage=Join-Path $store $folder
    Run git @('-c','core.longpaths=true','clone','--depth','1','--single-branch','--branch',$tag,$upstream,$stage)
    Push-Location $stage
    try{
      $patch=Join-Path $PSScriptRoot 'peach-update-portable.patch'
      Run git @('apply','--ignore-space-change','--check',$patch);Run git @('apply','--ignore-space-change',$patch)
      Run $node @('-e',"const fs=require('fs'),p='apps/desktop/package.json',d=JSON.parse(fs.readFileSync(p));d.version=process.argv[1];fs.writeFileSync(p,JSON.stringify(d,null,2)+'\n')",$ver)
      if(Test-Path (Join-Path $active '.env')){Copy-Item -LiteralPath (Join-Path $active '.env') -Destination (Join-Path $stage '.env')}
      foreach($pair in 'codex-package:codex-package-bin','pi:pi-bin','ripgrep:ripgrep-bin','claude:claude-code-bin'){
        $pin,$dir=$pair.Split(':')
        $dist=Join-Path $active "apps/$dir/win32-x64"
        $oldPin=Join-Path $active "tools/$pin/latest.json"
        $newPin=Join-Path $stage "tools/$pin/latest.json"
        if((Test-Path $dist) -and (Test-Path $oldPin) -and (Test-Path $newPin) -and (Get-FileHash $oldPin).Hash -eq (Get-FileHash $newPin).Hash){
          & robocopy $dist (Join-Path $stage "apps/$dir/win32-x64") /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP
          if($LASTEXITCODE -ge 8){throw "Cannot stage $dir"}
        }
      }
      Run $pnpm @('install','--frozen-lockfile','--prefer-offline','--prod=false')
      Run $node @('apps/desktop/scripts/build-remote-bundles.mjs')
      $tmp=Join-Path $store "$folder.json.tmp"
      [IO.File]::WriteAllText($tmp,(@{folder=$folder;version=$ver;tag=$tag}|ConvertTo-Json))
      if([IO.File]::Exists($state)){[IO.File]::Replace($tmp,$state,(Join-Path $store 'previous.json'))}else{[IO.File]::Move($tmp,$state)}
      $active=$stage
    }finally{Pop-Location}
  }
  $ready=(Get-Content -Raw (Join-Path $active 'apps/desktop/package.json') | ConvertFrom-Json).version
  Write-Output "Peach ready: $ready (installed Cindy $ver)"
}catch{
  Write-Warning "Peach update deferred; retaining $active. $($_.Exception.Message)"
  if($PrepareOnly){exit 1}
}finally{if($lock){$lock.Dispose()}}
if($PrepareOnly){exit 0}
Set-Location -LiteralPath $active
$env:XDT_ISOLATED='1';$env:XDT_ISOLATED_NAME='peach-pencil'
$env:XDT_USER_DATA_DIR=Join-Path $env:APPDATA 'Cindy-dev2-peach-pencil'
$env:CINDY_PEACH_LOCAL_PREVIEW='1'
if($RestartRunner){
  if(!$SkipDeps){Run $pnpm @('install','--frozen-lockfile','--prefer-offline','--prod=false')}
  & $node scripts/desktop-restart-runner.mjs --wait-ready --region=cn --isolated=peach-pencil --mock
}else{& $node scripts/desktop-dev-runner.mjs remote --region=cn}
exit $LASTEXITCODE