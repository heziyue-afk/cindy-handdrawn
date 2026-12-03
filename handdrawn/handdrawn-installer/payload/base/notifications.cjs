const {app,Notification,dialog,BrowserWindow,shell}=require('electron');
const fs=require('fs'),path=require('path'),cp=require('child_process');
const u=require('./update.cjs');
module.exports=function start(root,base,exe,name){
 const appId='Cindy.Handdrawn.Desktop';
 app.setAppUserModelId(appId);
 for(const folder of [app.getPath('desktop'),path.join(app.getPath('appData'),'Microsoft','Windows','Start Menu','Programs')]){
  const link=path.join(folder,name+'.lnk');
  try{if(fs.existsSync(link)&&shell.readShortcutLink(link).target.toLowerCase()===exe.toLowerCase())shell.writeShortcutLink(link,'update',{target:exe,appUserModelId:appId,icon:exe,iconIndex:0})}catch{}
 }
 const record=path.join(root,'notified.json');
 let promptOpen=false;
 async function poll(){
  const notice=u.json(path.join(root,'available.json'),null),seen=u.json(record,{});
  const active=u.json(path.join(root,'active.json'),null);
  if(notice&&u.cmp(notice.version,app.getVersion())>0&&seen.release!==notice.channel+'/'+notice.version&&Notification.isSupported()){
   new Notification({title:'Cindy 官方已发布 '+notice.version,body:'手绘版会在独立目录准备更新，并验证手绘外观。',icon:path.join(base,'peach.png')}).show();
   seen.release=notice.channel+'/'+notice.version;u.write(record,seen);
  }
  if(!active||u.cmp(active.version,app.getVersion())<=0||seen.ready===active.version||promptOpen)return;
  const win=BrowserWindow.getFocusedWindow()||BrowserWindow.getAllWindows().find(w=>w.isVisible());
  if(!win)return;
  promptOpen=true;
  try{
   const result=await dialog.showMessageBox(win,{type:'info',title:name,message:'手绘版 '+active.version+' 已准备好',detail:'手绘外观已通过验证。你可以现在重启，也可以稍后退出并重新打开。',buttons:['稍后','重启手绘版'],defaultId:0,cancelId:0});
   u.write(record,{...u.json(record,{}),ready:active.version});
   if(result.response===1){
    const ps=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');
    const child=cp.spawn(ps,['-NoProfile','-NonInteractive','-Command','Wait-Process -Id '+process.pid+' -ErrorAction SilentlyContinue; if ($env:CINDY_HANDDRAWN_PROFILE_MODE -eq "independent") { Start-Process -FilePath $env:CINDY_HANDDRAWN_LAUNCHER -ArgumentList "--independent" -WindowStyle Hidden } else { Start-Process -FilePath $env:CINDY_HANDDRAWN_LAUNCHER -WindowStyle Hidden }'],{windowsHide:true,detached:true,stdio:'ignore',env:{...process.env,CINDY_HANDDRAWN_LAUNCHER:exe}});
    child.once('spawn',()=>{child.unref();app.quit()});child.on('error',err=>console.warn(err.message));
   }
  }finally{promptOpen=false}
 }
 const tick=()=>poll().catch(err=>console.warn('Handdrawn notice:',err.message));
 setTimeout(tick,1000).unref();setInterval(tick,5000).unref();
};
