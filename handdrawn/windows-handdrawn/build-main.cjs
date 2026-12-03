const fs=require('fs'),path=require('path'),{createRequire}=require('module');
const repo=path.resolve(process.argv[2]||'../client-source'),desktop=path.join(repo,'apps/desktop');process.chdir(desktop);
const req=createRequire(path.join(repo,'package.json')),vite=req('vite'),ts=req('typescript');
const {transformProfile}=require('./profile-transform.cjs');
const Forge=req(path.join(path.dirname(req.resolve('@electron-forge/plugin-vite/package.json')),'dist/ViteConfig.js')).default;
const file=ts.createSourceFile('forge.config.ts',fs.readFileSync('forge.config.ts','utf8'),ts.ScriptTarget.Latest,true);
let conf;function walk(n){if(ts.isNewExpression(n)&&n.expression.getText(file)==='VitePlugin'){conf={};for(const a of n.arguments[0].properties){if(!['renderer','build'].includes(a.name.getText(file)))continue;conf[a.name.getText(file)]=a.initializer.elements.map(el=>Object.fromEntries(el.properties.filter(p=>p.initializer&&ts.isStringLiteral(p.initializer)).map(p=>[p.name.getText(file),p.initializer.text])))}return;}ts.forEachChild(n,walk)}walk(file);
if(!(conf.build.length>25&&conf.renderer.length===2))throw Error('Unknown Forge variant');
const gen=new Forge(conf,desktop,true), out=process.env.PEACH_MAIN_STAGE || path.resolve(desktop,'.peach-native');
async function go(){for(const item of [...conf.build,...conf.renderer.filter(r=>r.name==='desktop_capture')]){
 if(process.env.PEACH_MAIN_STAGE && item.entry!=='src/main/index.ts')continue;
 const target=item.name?'renderer':item.target||'main',cfg=await gen.resolveConfig(item,target);
 cfg.build.outDir=path.join(out,item.name?'renderer/'+item.name:'build');cfg.build.minify=false;cfg.build.sourcemap=false;cfg.logLevel='error';cfg.configFile=false;
 if (target === 'main') cfg.plugins.unshift({name:'peach-shared-profile',enforce:'pre',transform:transformProfile});
 // Product-specific presentation only, applied to this build's own source inputs.
 if(target==='main')cfg.plugins.unshift({name:'peach-windows-brand',enforce:'pre',transform(code,id){if(!id.replaceAll('\\','/').endsWith('/src/main/bootstrap-electron.ts'))return; for(const [a,b] of [['const WINDOWS_APP_USER_MODEL_ID = CURRENT_APP_ID;', "const WINDOWS_APP_USER_MODEL_ID = 'Cindy.Handdrawn.Desktop';"],["title: BRAND_NAME,\n    icon: app.isPackaged","title: 'Cindy 手绘版',\n    icon: process.env.CINDY_HANDDRAWN_ICON || (app.isPackaged"],[": path.join(__dirname, '../../resources/icon.png'),",": path.join(__dirname, '../../resources/icon.png')),"]]){code=code.replace(/\r\n/g,'\n');if(!code.includes(a))throw Error('Expected window-brand symbol not found');code=code.replace(a,b)}return code;}});
 console.log('Building '+(item.entry||item.name));await vite.build(cfg);
}}
go().catch(e=>{console.error(e.message);process.exit(1)});
