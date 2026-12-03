const f=require('fs'),p=require('path'),os=require('os'),u=require('./payload/base/update.cjs');
(async()=>{const qa=f.readFileSync('qa-root.txt','utf8').trim(), root=f.mkdtempSync(p.join(os.tmpdir(),'CindyUpgradeQA-')),profile=p.join(root,'channel'),base=p.resolve('payload/base'),old=u.json(p.join(qa,'active.json'));
const oldRepo=u.repoOf(qa,old),rel='editions/h111111111111/seed';
const mine=p.join(root,rel);f.mkdirSync(p.dirname(mine),{recursive:true});f.symlinkSync(oldRepo,mine,'junction');u.write(p.join(root,'active.json'),{version:'0.1.154',repo:rel});
console.log('Building using actual stable manifest + actual public v0.1.155 tag inside '+root);f.writeFileSync('upgrade-rehearsal-root.txt',root);
await u.update(root,base,{profile});console.log('Real upgrade result',u.json(p.join(root,'update-status.json')));
})().catch(e=>{console.error(e);process.exitCode=1});