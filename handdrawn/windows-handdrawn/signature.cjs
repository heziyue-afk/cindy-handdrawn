const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const tag='<link id="peach-signature-art" rel="stylesheet" href="./peach-signature/wordmark.css">';
const sessionTag='<link id="peach-sidebar-session-ink" rel="stylesheet" href="./peach-signature/sidebar-session-ink.css">';
const glideTag='<script defer src="./peach-signature/sidebar-session-glide.js"></script>';
const switchTag='<link id="peach-handdrawn-switch" rel="stylesheet" href="./peach-signature/handdrawn-switch.css">';
const controlsTag='<link id="peach-paper-controls" rel="stylesheet" href="./peach-signature/paper-controls.css">';
const navInkTag='<link id="peach-message-nav-ink" rel="stylesheet" href="./peach-signature/message-nav-ink.css">';
function atom(f,data){data=Buffer.from(data);if(fs.existsSync(f)&&fs.readFileSync(f).equals(data))return;const t=f+'.'+crypto.randomUUID()+'.part';fs.writeFileSync(t,data,{flag:'wx'});fs.renameSync(t,f)}
function apply(repo,renderer=path.join(repo,'apps/desktop/.peach-native/renderer/main_window')){
 require('./scheduler-selection.cjs').apply(repo,renderer);
 const index=path.join(renderer,'index.html');
 const html=fs.readFileSync(index,'utf8');if(!html.includes('</head>'))throw Error('Unrecognized renderer');
 const dest=path.join(renderer,'peach-signature');fs.mkdirSync(dest,{recursive:true});
 for(const file of ['sign-light.svg','sign-dark.svg','sign-light-write.svg','sign-dark-write.svg','wordmark.css','sidebar-session-ink.css','sidebar-session-glide.js','handdrawn-switch.css','switch-track.svg','switch-peach.svg','paper-controls.css','message-nav-ink.css'])atom(path.join(dest,file),fs.readFileSync(path.join(__dirname,'signature',file)));
 const missing=[tag,sessionTag,glideTag,switchTag,controlsTag,navInkTag].filter(t=>!html.includes(t));if(missing.length)atom(index,html.replace('</head>',missing.join('\n  ')+'\n  </head>'));
}
function applyInstalled(root){
 root=fs.realpathSync.native(root);
 const ptr=JSON.parse(fs.readFileSync(path.join(root,'active.json'),'utf8').replace(/^\uFEFF/,''));
 if(!/^(editions\/h[0-9a-f]{12}\/seed|releases\/v[0-9.]+-[a-f0-9]{12})$/.test(ptr.repo))throw Error('Unexpected release folder');
 const repo=path.resolve(root,ptr.repo),h=path.join(repo,'apps/desktop/.peach-native/renderer/main_window/index.html');if(!fs.existsSync(h))return;
 if(fs.realpathSync.native(h).toLowerCase()!==h.toLowerCase())throw Error('Expected local handdrawn renderer');
 apply(repo);
}
module.exports={apply,applyInstalled};if(require.main===module){if(process.argv[2]==='--installed')applyInstalled(process.argv[3]);else apply(path.resolve(process.argv[2]));}
