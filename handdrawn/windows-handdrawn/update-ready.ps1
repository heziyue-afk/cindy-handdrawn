param([string]$ReleaseVersion,[ValidateSet('release','beta','canary')][string]$Channel='release')
$ErrorActionPreference='Stop'
$tools=$PSScriptRoot
$root=Split-Path -Parent $tools
$app=Join-Path $env:LOCALAPPDATA 'Programs\CindyHanddrawn'
# The launcher also probes the locally installed official copy. The channel watcher supplies the actual target.
if(!$ReleaseVersion){return}
$lock=$null
try{
 try{$lock=[IO.File]::Open((Join-Path $app 'build.lock'),'OpenOrCreate','ReadWrite','None')}catch{return}
 $ver=if($ReleaseVersion){$ReleaseVersion}else{([Diagnostics.FileVersionInfo]::GetVersionInfo((Join-Path $env:ProgramFiles 'Cindy\Cindy.exe'))).ProductVersion}
 if([version](Get-Content (Join-Path $app 'version.txt') -Raw) -ge [version]$ver){return}
 $engine=Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
 & $engine -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File (Join-Path $root 'Peach-Update.ps1') -PrepareOnly -ReleaseVersion $ver -Channel $Channel
 if($LASTEXITCODE){throw 'Source update deferred'}
 $state=Get-Content (Join-Path $root 'peach-releases/active.json') -Raw |ConvertFrom-Json
 if($state.folder -notmatch '^v[0-9.]+-[0-9a-f]{8}$'){throw 'No prepared source'}
 $repo=(Resolve-Path -LiteralPath (Join-Path $root ('peach-releases/'+$state.folder))).Path
 if($repo -eq ([IO.File]::ReadAllText((Join-Path $app 'ready.txt'))).Trim()){return}
 $desk=Join-Path $repo 'apps/desktop'
 if((Get-Content (Join-Path $desk 'package.json') -Raw|ConvertFrom-Json).version -ne $ver){throw 'Version mismatch'}
 $env:CINDY_AUTH_REGION='cn';$env:VITE_CINDY_AUTH_REGION='cn';$env:NODE_OPTIONS='--max-old-space-size=12288'
 $node=Join-Path $root 'client-source/.git/build-bin/node.exe'
 $active=[IO.File]::ReadAllText((Join-Path $app 'ready.txt')).Trim()
 $binding='node_modules/better-sqlite3/build/Release/better_sqlite3.node'
 $dst=Join-Path $repo $binding
 $same=$true
 foreach($pkg in 'better-sqlite3','electron'){
  $metadata="node_modules/$pkg/package.json"
  if((Get-Content (Join-Path $active $metadata) -Raw | ConvertFrom-Json).version -ne (Get-Content (Join-Path $repo $metadata) -Raw | ConvertFrom-Json).version){$same=$false}
 }
 if($same){
  [void][IO.Directory]::CreateDirectory((Split-Path -Parent $dst))
  Copy-Item -LiteralPath (Join-Path $active $binding) -Destination ($dst+'.next') -Force
  if(Test-Path $dst){[IO.File]::Replace($dst+'.next',$dst,$dst+'.previous')}else{[IO.File]::Move($dst+'.next',$dst)}
 }else{
  Push-Location $repo
  try{& $node node_modules/@electron/rebuild/lib/cli.js -f -o better-sqlite3;if($LASTEXITCODE){throw 'SQLite rebuild failed'}}finally{Pop-Location}
 }
 foreach($file in 'build-main.cjs','build-renderer.cjs'){& $node (Join-Path $tools $file) $repo;if($LASTEXITCODE){throw "Build failed: $file"}}
 foreach($n in 'cmaps','standard_fonts'){
  $out=Join-Path $desk ('.peach-native/renderer/main_window/pdfjs/'+$n);[void][IO.Directory]::CreateDirectory($out)
  Get-ChildItem -LiteralPath (Join-Path $repo ('node_modules/pdfjs-dist/'+$n)) -File | Copy-Item -Destination $out -Force
 }
 & $node (Join-Path $tools 'stage.cjs') $repo
 if($LASTEXITCODE){throw 'Failed to stage offline application'}
 foreach($entry in '.peach-native/launch/boot.cjs','.peach-native/build/index.js','.peach-native/renderer/desktop_capture/index.html','.peach-native/renderer/main_window/index.html'){if(!(Test-Path (Join-Path $desk $entry))){throw 'Incomplete build'}}
 & $engine -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File (Join-Path $tools 'verify-window.ps1') -Repository $repo
 if($LASTEXITCODE){throw 'Handdrawn window verification failed'}
 foreach($f in 'ready','version'){$v=if($f -eq 'ready'){$repo}else{$ver};$path=Join-Path $app ($f+'.txt');[IO.File]::WriteAllText($path+'.next',$v);[IO.File]::Replace($path+'.next',$path,$path+'.previous')}
 [IO.File]::WriteAllText((Join-Path $app 'update-result.txt'),"Ready: $ver")
}catch{[IO.File]::WriteAllText((Join-Path $app 'update-result.txt'), $_.Exception.Message);exit 1}finally{if($lock){$lock.Dispose()}}