const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process');
const repo=path.resolve(process.argv[2]),base=path.resolve(process.argv[3]),desk=path.join(repo,'apps/desktop'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'CindyHanddrawnQA-')),prof=path.join(tmp,'profile'),rec=path.join(tmp,'ready.json');
for(const f of ['profile','AppData/Roaming','AppData/Local'])fs.mkdirSync(path.join(tmp,f),{recursive:true});
const env={...process.env,PEACH_BASE:base,PEACH_ROOT:tmp,PEACH_RECEIPT:rec,PEACH_SMOKE:'1',USERPROFILE:tmp,APPDATA:path.join(tmp,'AppData/Roaming'),LOCALAPPDATA:path.join(tmp,'AppData/Local'),XDT_USER_DATA_DIR:prof,XDT_ISOLATED:'1',XDT_ISOLATED_NAME:'peach-test',XDT_SCHEDULER_PASSIVE:'1',XDT_DISABLE_GLOBAL_SHORTCUTS:'1',XDT_DESKTOP_DEV_MODE:'remote',CINDY_AUTH_REGION:'cn',VITE_CINDY_AUTH_REGION:'cn',XDT_ENDPOINT_MANIFEST_FILE:path.join(repo,'config/endpoint.json'),CINDY_HANDDRAWN_ICON:path.join(base,'peach.ico')};
env.CINDY_HANDDRAWN_PROFILE_MODE='independent';
delete env.CINDY_HANDDRAWN_VIEW_DATA_DIR;
const bin=path.join(repo,'node_modules/electron/dist/electron.exe'),fd=fs.openSync(path.join(tmp,'launch.log'),'a');
console.log('Smoke directory '+tmp);
const child=cp.spawn(bin,[path.join(desk,'.peach-native/launch'),'--isolated=peach-test','--passive'],{cwd:desk,env,stdio:['ignore',fd,fd],windowsHide:true});
const start=Date.now();const timer=setInterval(()=>{if(fs.existsSync(rec)){const x=JSON.parse(fs.readFileSync(rec));if(!x.ink||path.resolve(x.root)!==desk||x.version!==JSON.parse(fs.readFileSync(path.join(desk,'package.json'))).version)throw Error('wrong rendered variant');console.log('PASS '+JSON.stringify(x));clearInterval(timer);child.unref();process.exit(0)}
 if(Date.now()-start>100000||child.exitCode!==null){clearInterval(timer);try{child.kill()}catch{}console.error('No verified handdrawn window: '+tmp);process.exit(1)}},300);
