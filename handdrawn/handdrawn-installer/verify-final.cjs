const fs=require('fs'),p=require('path'),os=require('os'),assert=require('assert/strict'),cp=require('child_process'),crypto=require('crypto');
const qa=fs.readFileSync('final-qa.txt','utf8').trim(),ed=fs.readFileSync(p.join(qa,'edition.txt'),'utf8').trim(),base=p.join(qa,'editions',ed,'base'),u=require(p.join(base,'update.cjs')),ptr=p.join(qa,'active.json'),orig=fs.readFileSync(ptr),active=JSON.parse(orig),repo=u.repoOf(qa,active),profile=p.join(qa,'profile');
(async()=>{const sc=p.join(base,'smoke.cjs'),node=p.join(p.dirname(base),'toolchain','node.exe');
 const out=cp.execFileSync(node,[sc,repo,base],{encoding:'utf8',timeout:130000});console.log(out.trim());const fake=out.match(/Smoke directory (.+)/)[1].trim();
 const themeRoot=p.join(fake,'.cindy','themes'),themeIndex=p.join(themeRoot,'.packages','installed.json');function find(dir,file){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const f=p.join(dir,e.name);if(e.isDirectory()){const child=find(f,file);if(child)return child;}else if(e.name===file)return f}}
 const light=find(themeRoot,'light.json'),ini=find(themeRoot,'installed.json');assert(light&&ini);const doc=JSON.parse(fs.readFileSync(light));doc['x-qa-personal-note']='my theme edits must survive';fs.writeFileSync(light,JSON.stringify(doc,null,1));
 const digest=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),oldTheme=digest(light),oldIndex=digest(ini);
 const script=fs.readFileSync(sc,'utf8').replace("fs.mkdtempSync(path.join(os.tmpdir(),'CindyHanddrawnQA-'))",JSON.stringify(fake));const second=p.join(qa,'smoke-existing.cjs');fs.writeFileSync(second,script);
 fs.unlinkSync(p.join(fake,'ready.json'));fs.unlinkSync(p.join(fake,'theme-initialized.json'));await new Promise(x=>setTimeout(x,2200));
 const reopened=cp.execFileSync(node,[second,repo,base],{encoding:'utf8',timeout:130000});assert(reopened.includes('"themeInstall":"preserved"'));console.log('Modified user theme reopened without overwrite');
 assert.equal(digest(light),oldTheme);assert.equal(digest(ini),oldIndex);
 const status=()=>u.json(p.join(qa,'update-status.json'));await u.update(qa,base,{profile});console.log('actual stable:',status());assert.equal(status().state,'current');
 u.write(p.join(profile,'update-channel-settings.json'),{enableBeta:true});await u.update(qa,base,{profile});console.log('actual beta:',status());assert.equal(status().state,'waiting-source');assert(fs.readFileSync(ptr).equals(orig));
 const v='0.1.9999',cfg={profile,manifest:{app:{version:v}},findTag:async()=>({name:'test',sha:'1'.repeat(40)}),prepare:async()=>{}};let error=false;try{await u.update(qa,base,{...cfg,verify:async()=>{throw Error('QA injected incompatible bundle')}})}catch{error=true}
 assert(error);assert(fs.readFileSync(ptr).equals(orig));assert.equal(status().state,'deferred');
 await u.update(qa,base,{...cfg,verify:async()=>{assert(fs.readFileSync(ptr).equals(orig))}});assert.equal(u.json(ptr).version,v);assert.deepEqual(u.json(p.join(qa,'previous.json')),active);
 const newer=fs.readFileSync(ptr),setup=p.resolve('../Cindy-Handdrawn-Setup-x64.exe');cp.execFileSync(setup,['--qa',qa],{timeout:180000,windowsHide:true});
 assert(fs.readFileSync(ptr).equals(newer));assert.equal(digest(light),oldTheme);assert.equal(digest(ini),oldIndex);console.log('PASS incompatible/successful simulated updates plus actual EXE reinstall. Active newer version, customized light.json and installed index unchanged.');
})().catch(e=>{console.error(e);process.exitCode=1});