const fs=require('fs'),path=require('path');
const repo=path.resolve(process.argv[2]),desktop=path.join(repo,'apps/desktop'),compiled=path.join(desktop,'.peach-native'),renderer=path.join(compiled,'renderer/main_window'),launch=path.join(compiled,'launch');
const h=path.join(renderer,'index.html');let html=fs.readFileSync(h,'utf8');for(const x of html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g))if(!fs.existsSync(path.join(renderer,x[1])))throw new Error('Missing entry '+x[1]);
fs.writeFileSync(path.join(renderer,'peach-default.js'),"try{if(!localStorage.getItem('theme.familyId'))localStorage.setItem('theme.familyId','629f334d2dbef20aeeba49dce38ac6c2-local')}catch{}");
if(!html.includes('peach-default.js'))fs.writeFileSync(h,html.replace('<head>','<head>\n    <script src="./peach-default.js"></script>'));
for(const n of ['cmaps','standard_fonts']){const orig=path.join(repo,'node_modules/pdfjs-dist',n);if(!fs.existsSync(path.join(renderer,'pdfjs',n)))(()=>{const d=path.join(renderer,'pdfjs',n);fs.mkdirSync(d,{recursive:true});for(const e of fs.readdirSync(orig,{withFileTypes:true}))if(e.isFile())fs.copyFileSync(path.join(orig,e.name),path.join(d,e.name));})()}
fs.mkdirSync(launch,{recursive:true});fs.copyFileSync(path.join(__dirname,'boot.cjs'),path.join(launch,'boot.cjs'));
fs.writeFileSync(path.join(launch,'handdrawn-account-sync.ready'),'1\n');
fs.writeFileSync(path.join(launch,'handdrawn-startup-r2.ready'),'2\n');
const version=JSON.parse(fs.readFileSync(path.join(desktop,'package.json'))).version;fs.writeFileSync(path.join(launch,'package.json'),JSON.stringify({name:'cindy',productName:'Cindy',version,main:'boot.cjs'}));
require('./signature.cjs').apply(repo);
