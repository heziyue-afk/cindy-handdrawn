// Handdrawn-only compatibility layer. New builds use the source transform.
// Older installed editions use only exact, recognized SchedulerPage bundles.
const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto'),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const old='onSelect={(s) => setSelectedId(s.id)}';
const fixed='onSelect={(s) => {\n                setSelectedId(s.id);\n                if (focusId && focusId !== s.id) {\n                  const next = new URLSearchParams(location.search);\n                  next.set("focus", s.id);\n                  next.delete("edit");\n                  navigate({ pathname: location.pathname, search: next.toString() }, { replace: true, state: location.state, preventScrollReset: true });\n                }\n              }}';
function transform(s){return s.includes(old)?s.replace(old,fixed):s}
function plugin(){return {name:'peach-scheduler-selection',enforce:'pre',transform(s,id){if(id.replaceAll('\\','/').endsWith('/features/scheduler/SchedulerPage.tsx'))return transform(s);}}}
function apply(repo,renderer=p.join(repo,'apps/desktop/.peach-native/renderer/main_window')){const a=p.join(renderer,'assets'),map=require('./scheduler-bundles.json');for(const [name,spec] of Object.entries(map)){const f=p.join(a,name);if(!fs.existsSync(f))continue;const src=fs.readFileSync(f,'utf8'),h=hash(src);if(h===spec.after)continue;if(h!==spec.before)continue;const out=src.replace(spec.a,spec.b);if(hash(out)!==spec.after)throw Error('Unexpected automation bundle output');const tmp=f+'.'+crypto.randomUUID()+'.part';fs.writeFileSync(tmp,out,{flag:'wx'});fs.renameSync(tmp,f);}}
module.exports={transform,apply,plugin};
