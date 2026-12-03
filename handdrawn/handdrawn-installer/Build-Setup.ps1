$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$arch=(Resolve-Path handdrawn.7z).Path
$hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $arch).Hash.ToLowerInvariant()
$cs=[IO.File]::ReadAllText((Resolve-Path Setup.template.cs)).Replace('@@DIGEST@@',$hash)
[IO.File]::WriteAllText((Join-Path (Get-Location) 'Setup.cs'),$cs,[Text.UTF8Encoding]::new($true))
$dst=Join-Path (Resolve-Path ..) 'Cindy-Handdrawn-Setup-x64.exe'
$z=Join-Path $env:ProgramFiles '7-Zip'
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 /target:winexe /optimize+ /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:Microsoft.CSharp.dll "/win32icon:payload/base/peach.ico" "/resource:$arch,payload" "/resource:$z\7z.exe,extractor" "/resource:$z\7z.dll,extractorLib" "/out:$dst" Setup.cs
if($LASTEXITCODE){exit $LASTEXITCODE}
(Get-Item -LiteralPath $dst).Length
(Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash