import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { dataOwnerStorageKey, ownerScopedPath } from '../../dataOwnerPath';

const fixture = vi.hoisted(() => ({
  root: '', appData: '', owner: 'example-owner', generation: 1, choose: vi.fn(), stable: () => {},
}));
vi.mock('electron', () => ({
  app: {isPackaged:true, getPath:(name:string) => name === 'appData' ? fixture.appData : path.join(fixture.root,'CindyHanddrawn')},
  dialog: {showOpenDialog: fixture.choose},
}));
vi.mock('../../logger', () => ({createLogger: () => ({warn:vi.fn()})}));
vi.mock('../../maker-host/logger-adapter.js', () => ({desktopMakerLogger: {child: () => ({info:vi.fn(),warn:vi.fn(),error:vi.fn(),debug:vi.fn()})}}));
vi.mock('../../appSessionState', () => ({
  getActiveAppSession: () => ({mode:'cloud', dataOwnerId:fixture.owner, generation:fixture.generation}),
  isAppSessionBoundaryPending: () => false,
  onAppSessionStable: (f:()=>void) => { fixture.stable = f; },
}));
vi.mock('../../ownerContext.js', () => ({
  ownerScopedPath:(name:string) => ownerScopedPath(path.join(fixture.root,'CindyHanddrawn'),fixture.owner,name),
}));
import { chooseHanddrawnRoutes, registerHanddrawnRouteImport } from '../handdrawnImport';
import { readStoredModelGroupsConfig } from '../store';
const config = { routes:[{id:'g1', name:'My routes',strategy:'order',candidates:[{agentKind:'codex',providerId:'openai',model:'test-model',agentDeviceId:'share:test'}]}] };
function setup() {
  fixture.root = fs.mkdtempSync(path.join(os.tmpdir(),'handdrawn-routes-'));
  fixture.owner = 'example-owner';
  fixture.generation++;
  const realAppData = path.join(fixture.root, 'profile');
  fs.mkdirSync(realAppData);
  fixture.appData = path.join(fixture.root, 'profile-alias');
  fs.symlinkSync(realAppData, fixture.appData, process.platform === 'win32' ? 'junction' : 'dir');
  const source = ownerScopedPath(path.join(realAppData,'Cindy'),fixture.owner,'model-groups.json');
  fs.mkdirSync(path.dirname(source),{recursive:true});
  fs.writeFileSync(source,JSON.stringify(config));
  return source;
}
afterEach(() => { fs.rmSync(fixture.root,{recursive:true,force:true}); });
it('restores routes once, including their remote executor, without a running official host', () => {
  const source = setup();
  registerHanddrawnRouteImport();
  fixture.stable();
  const saved = readStoredModelGroupsConfig();
  expect(saved.routes.map(r => r.id)).toEqual(['g1']);
  expect(saved.routes[0].candidates[0].agentDeviceId).toBe('share:test');
  expect(fs.readFileSync(source,'utf8')).toBe(JSON.stringify(config));
});
it('checks the owner of a portable file and the login generation across the file picker', async () => {
  setup();
  const file = path.join(fixture.root,'portable.json');
  const pack = (owner:string) => fs.writeFileSync(file,JSON.stringify({format:'cindy-handdrawn-routes-v1',owner:dataOwnerStorageKey(owner),config}));
  fixture.choose.mockResolvedValue({filePaths:[file]});
  pack('another-owner');
  await expect(chooseHanddrawnRoutes()).rejects.toThrow('账号');
  pack(fixture.owner);
  await expect(chooseHanddrawnRoutes()).resolves.toBe(1);
  await expect(chooseHanddrawnRoutes()).resolves.toBe(0);
  fixture.choose.mockImplementationOnce(async () => { fixture.generation++; return {filePaths:[file]}; });
  await expect(chooseHanddrawnRoutes()).rejects.toThrow('切换');
});
