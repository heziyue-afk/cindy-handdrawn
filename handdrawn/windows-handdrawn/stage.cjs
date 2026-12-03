const fs=require('fs'),path=require('path');
const repo=path.resolve(process.argv[2]),desktop=path.join(repo,'apps/desktop'),compiled=path.join(desktop,'.peach-native'),launch=path.join(compiled,'launch');
const stagedRenderer=process.env.PEACH_RENDER_STAGE;
const renderer=stagedRenderer || path.join(compiled,'renderer/main_window');
const h=path.join(renderer,'index.html');let html=fs.readFileSync(h,'utf8');for(const x of html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g))if(!fs.existsSync(path.join(renderer,x[1])))throw new Error('Missing entry '+x[1]);
fs.writeFileSync(path.join(renderer,'peach-default.js'),"try{if(!localStorage.getItem('theme.familyId'))localStorage.setItem('theme.familyId','629f334d2dbef20aeeba49dce38ac6c2-local')}catch{}");
if(!html.includes('peach-default.js'))fs.writeFileSync(h,html.replace('<head>','<head>\n    <script src="./peach-default.js"></script>'));
for (const folder of ['cmaps', 'standard_fonts']) {
  const source = path.join(repo, 'node_modules/pdfjs-dist', folder);
  const target = path.join(renderer, 'pdfjs', folder);
  if (fs.existsSync(target)) continue;
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (entry.isFile()) fs.copyFileSync(path.join(source, entry.name), path.join(target, entry.name));
  }
}
require('./signature.cjs').apply(repo,renderer);
if (!stagedRenderer) {
  fs.mkdirSync(launch,{recursive:true});
  fs.copyFileSync(path.join(__dirname,'boot.cjs'),path.join(launch,'boot.cjs'));
  fs.copyFileSync(path.join(__dirname,'profile.cjs'),path.join(launch,'profile.cjs'));
  const version=JSON.parse(fs.readFileSync(path.join(desktop,'package.json'))).version;
  fs.writeFileSync(path.join(launch,'package.json'),JSON.stringify({name:'cindy',productName:'Cindy',version,main:'boot.cjs'}));
  require('./avatar-assets.cjs').installCompanionPortrait(desktop);
}
