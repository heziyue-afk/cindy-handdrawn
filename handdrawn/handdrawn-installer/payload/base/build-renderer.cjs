const fs=require('fs'),path=require('path'),{createRequire}=require('module');
const repo=path.resolve(process.argv[2]||'../client-source'),desktop=path.join(repo,'apps/desktop');process.chdir(desktop);
const req=createRequire(path.join(repo,'package.json')),vite=req('vite');
(async()=>{const cfg=(await vite.loadConfigFromFile({command:'build',mode:'production'},path.join(desktop,'vite.renderer.config.ts'))).config;cfg.base='./';cfg.mode='production';cfg.configFile=false;cfg.logLevel='error';cfg.build.outDir=process.env.PEACH_RENDER_STAGE || path.join(desktop,'.peach-native/renderer/main_window');
cfg.plugins.unshift({name:'peach-profile-default',enforce:'pre',transform(code,id){if(id.replaceAll('\\','/').endsWith('/renderer/hooks/useTheme.ts')){const a='import.meta.env.DEV && tryGetFamily(personalFamily)';if(!code.includes(a))throw Error('unknown family default');return code.replace(a,'tryGetFamily(personalFamily)')}}});
cfg.plugins.unshift(require('./scheduler-selection.cjs').plugin());
cfg.plugins.unshift(require('./avatar-assets.cjs').rendererPlugin(desktop));
await vite.build(cfg);

})().catch(e=>{console.error(e.message);process.exit(1)});
