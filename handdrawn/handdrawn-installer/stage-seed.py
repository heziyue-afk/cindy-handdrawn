import os,shutil,zipfile,json,struct,subprocess,tarfile,pathlib,hashlib
from pathlib import Path
root=Path(__file__).resolve().parent;src=root.parent/'client-source';stage=Path('\\\\?\\'+str(root/'payload'));seed=stage/'seed';desk=seed/'apps/desktop';stage.mkdir(exist_ok=True);seed.mkdir(exist_ok=True)
def cp(f,t):
 t.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(f,t)
def tree(f,t):
 if f.exists():shutil.copytree(f,t,dirs_exist_ok=True)
# Source files belong to the open source distribution. Never include workspace profiles or .env.
paths=['config','packages','scripts','apps/desktop/drizzle','apps/desktop/resources','apps/desktop/package.json','package.json','pnpm-workspace.yaml','LICENSE','NOTICE']
args=['git','ls-files','-z','--',*paths]
files=subprocess.check_output(args,cwd=src).decode().split('\0')
for p in filter(None,files):
 f=src/p
 if not f.is_file() or f.is_symlink() or f.name.startswith('.env') or '.git' in f.parts:continue
 if any(i in p.split('/') for i in ['__tests__','__fixtures__','testdata','fixtures','test-results']):continue
 cp(f,seed/p)
# Staged/compiled desktop files. Keep generated product resources, not logs, cache, test or local secrets.
for name in ['agent-net','anthropic-compat-proxy','bot-packages','cc-manager','companion-preset-avatars','device-link-relay','legacy-teammate-avatars','pi-manager','remote-file-service','system-skills','tools']:
 tree(src/'apps/desktop/resources'/name,desk/'resources'/name)
for p in ['build','launch','renderer']:
 tree(src/'apps/desktop/.peach-native'/p,desk/'.peach-native'/p)
tree(src/'node_modules/electron/dist',seed/'node_modules/electron/dist')
for name in ['package.json','LICENSE','index.js','path.txt']:
 f=src/'node_modules/electron'/name
 if f.is_file():cp(f,seed/'node_modules/electron'/name)
# Production npm closure and native libraries explicitly selected by Cindy's shipped desktop bundle.
# Exclude the upstream JS app and any private/bundled agent executables separate from this closure.
off=Path(os.environ['ProgramFiles'])/'Cindy/resources';f=(off/'app.asar').open('rb');a,b,c,d=struct.unpack('<4I',f.read(16));header=json.loads(f.read(d));base=8+b
def walk(v,p):
 for n,e in v.get('files',{}).items():
  rel=p/n
  if 'files' in e:yield from walk(e,rel)
  else:yield rel,e
for top in ['node_modules','native']:
 for rel,e in walk(header['files'][top],Path(top)):
  if any(x in {'.tap','.nyc_output','coverage','test','tests','__tests__','.github','benchmark','benchmarks'} for x in rel.parts):continue
  assert '..' not in rel.parts and not rel.is_absolute()
  dest=(seed/rel if top=='node_modules' else desk/rel)
  if 'link' in e:raise RuntimeError('unexpected ASAR link '+str(rel))
  if e.get('unpacked'):cp(off/'app.asar.unpacked'/rel,dest)
  else:
   dest.parent.mkdir(parents=True,exist_ok=True);f.seek(base+int(e['offset']));dest.write_bytes(f.read(e['size']))
# Dev runtime resolves sqlite-vec/other platform assets and engine source resources via workspace paths.
for name in ['sqlite-vec','sqlite-vec-windows-x64','node-machine-id']:
 tree(src/'node_modules'/name,seed/'node_modules'/name)
for name in ['THIRD-PARTY-NOTICES.txt','THIRD-PARTY-RESTRICTED.txt']:
 cp(off/name,desk/'resources'/name)
p=src/'.git/build-bin/node.exe';cp(p,stage/'toolchain/node.exe')
for n in ['LICENSE','NOTICE']:cp(src/n,stage/'licenses'/n)
version=json.loads((desk/'package.json').read_text('utf8'))['version'];(stage/'seed-version.txt').write_text(version)
print('seed ready',version,flush=True)
