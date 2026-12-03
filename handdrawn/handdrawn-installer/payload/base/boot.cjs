const {app,nativeImage,shell}=require('electron'),fs=require('fs'),path=require('path'),cp=require('child_process');
const desktop=path.resolve(__dirname,'../..'),base=process.env.PEACH_BASE,root=process.env.PEACH_ROOT,receipt=process.env.PEACH_RECEIPT;
if(!base||!root||!receipt)throw Error('Start Cindy Handdrawn using its EXE.');
require(path.join(base,'profile.cjs')).configureProfile(app);
app.setAppPath(desktop);
const smoke=process.env.PEACH_SMOKE==='1',exe=path.join(root,'CindyHanddrawn.exe'),name='Cindy 手绘版',family='629f334d2dbef20aeeba49dce38ac6c2-local';
const restartArgs=process.env.CINDY_HANDDRAWN_PROFILE_MODE==='independent'?' --independent':'';
const marker=path.join(root,'theme-initialized.json');let initBusy=false,firstTry=true;
const update=()=>{if(smoke)return;const log=fs.openSync(path.join(root,'update.log'),'a');try{const p=cp.spawn(path.join(path.dirname(base),'toolchain','node.exe'),[path.join(base,'update.cjs'),root],{detached:true,windowsHide:true,stdio:['ignore',log,log]});p.unref();}finally{fs.closeSync(log)}};
app.whenReady().then(()=>{if(!smoke){require(path.join(base,'notifications.cjs'))(root,base,exe,name);setTimeout(update,15000).unref();setInterval(update,3600000).unref();}});
app.on('browser-window-created',(_e,w)=>{
 const wc=w.webContents;
 const expected=path.join(desktop,'.peach-native','renderer','main_window','index.html');
 const ours=()=>{try{const u=new URL(wc.getURL());return u.protocol==='file:'&&path.resolve(require('url').fileURLToPath(u)).toLowerCase()===expected.toLowerCase()}catch{return false}};
 const init=async()=>{if(initBusy||fs.existsSync(marker)||!ours())return;initBusy=true;try{
 const arg=JSON.stringify(path.join(base,'peach.cindy'));
 const result=await wc.executeJavaScript("(async()=>{const a=window.electronAPI;if(!a?.localThemes?.list||!a?.cindyFiles?.open)return 'later';const v=await a.localThemes.list();if(!v?.success)return 'later';const selected=localStorage.getItem('theme.familyId');if(selected && selected!=='"+family+"')return 'preserved';if(v.themes.some(t=>t.family==='"+family+"'||t.id==='d92864b9fa92b515766d7a49ef9844d2-local'||t.id==='4b7d8f5592caeec44acbf155adabade0-local'))return 'preserved';return (await a.cindyFiles.open("+arg+")).type==='theme'?'installed':'later'})()");
 if(result==='preserved'||result==='installed'){fs.writeFileSync(marker,JSON.stringify({result}));if(result==='installed'&&firstTry){firstTry=false;wc.reload();}}
 }finally{initBusy=false}};
 let attempts=0;const timer=setInterval(async()=>{if(w.isDestroyed()||++attempts>130){clearInterval(timer);return}if(!ours())return;
 try{await init();if(w.isDestroyed()||!ours())return;const st=await wc.executeJavaScript("({theme:document.documentElement.dataset.theme,ink:!!document.getElementById('cindy-peach-interactions'),buttons:document.querySelectorAll('button').length})");
 if(st.buttons>1&&fs.existsSync(marker)&&(!smoke||st.ink)){
 if(smoke){
   const loginReady=await wc.executeJavaScript("Boolean(document.querySelector('[data-testid=login-local-mode]')?.offsetWidth && document.querySelector('[data-testid=login-brand-hero]')?.currentSrc?.includes('cindy-portrait-cutout-'))");
   if(!loginReady)return;
 }
 const icon=nativeImage.createFromPath(path.join(base,'peach.png'));if(!icon.isEmpty())w.setIcon(icon);if(!smoke)w.setAppDetails({appId:'Cindy.Handdrawn.Desktop',relaunchCommand:'"'+exe+'"'+restartArgs,relaunchDisplayName:name,appIconPath:exe,appIconIndex:0});if(w.getTitle()==='Cindy')w.setTitle(name);
 fs.writeFileSync(receipt,JSON.stringify({pid:process.pid,version:app.getVersion(),root:desktop,ink:st.ink,theme:st.theme,buttons:st.buttons,themeInstall:JSON.parse(fs.readFileSync(marker)).result}));clearInterval(timer);if(smoke)setTimeout(()=>app.quit(),150).unref();
 }}catch(e){if(smoke)fs.writeFileSync(path.join(root,'smoke-last-error.txt'),String(e.message));}},450);timer.unref();
 w.on('page-title-updated',(e,t)=>{if(t==='Cindy'){e.preventDefault();w.setTitle(name)}});
});
const stagedMain = path.resolve(__dirname, '../build/account-sync-index.js');
require(fs.existsSync(stagedMain) ? stagedMain : '../build/index.js');
