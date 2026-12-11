import { app, dialog } from 'electron';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getActiveAppSession, isAppSessionBoundaryPending, onAppSessionStable } from '../appSessionState';
import { dataOwnerStorageKey, ownerScopedPath } from '../dataOwnerPath';
import { createLogger } from '../logger';
import { readBoundedFileNoFollowSync } from '../utils/readBoundedFile';
import { normalizeModelGroupsConfig, type ModelGroupsConfig } from '../../shared/modelGroups';
import { readStoredModelGroupsConfig, writeModelGroupsConfig } from './store';

const log = createLogger('handdrawn-route-import');
function mergeRoutes(current: ModelGroupsConfig, input: unknown) {
  const imported = normalizeModelGroupsConfig(input);
  const added = imported.routes.filter(route => !route.parent && !current.routes.some(existing => existing.id === route.id));
  const sources = imported.sourceRoutes?.filter(route => !route.auto && !current.sourceRoutes?.some(existing => existing.id === route.id)) ?? [];
  if (added.length || sources.length) {
    const saved = writeModelGroupsConfig({ ...current, routes: [...current.routes, ...added], sourceRoutes: [...(current.sourceRoutes ?? []), ...sources] });
    return added.filter(item => saved.routes.some(route => route.id === item.id)).length
      + sources.filter(item => saved.sourceRoutes?.some(route => route.id === item.id)).length;
  }
  return 0;
}
function importOfficial() {
  const {mode, dataOwnerId} = getActiveAppSession();
  if (!app.isPackaged || mode !== 'cloud' || !dataOwnerId || isAppSessionBoundaryPending()) return;
  const dest = ownerScopedPath(app.getPath('userData'), dataOwnerId);
  const marker = path.join(dest, '.handdrawn-route-import-v1');
  if (existsSync(marker)) return;
  // macOS can expose the profile through a path alias (e.g. /var -> /private/var).
  const official = path.join(realpathSync(app.getPath('appData')), 'Cindy');
  const file = ownerScopedPath(official, dataOwnerId, 'model-groups.json');
  if (!existsSync(file)) return;
  const bytes = readBoundedFileNoFollowSync(file, 2 * 1024 * 1024, { containWithin: ownerScopedPath(official, dataOwnerId) });
  if (!bytes) return;
  mergeRoutes(readStoredModelGroupsConfig(), JSON.parse(bytes.toString('utf8')));
  mkdirSync(dest, {recursive:true});
  writeFileSync(marker, '1\n');
}
export function registerHanddrawnRouteImport() {
  const restore = () => {
    try { importOfficial(); }
    catch (error) { log.warn('Could not import official model routes', error); }
  };
  onAppSessionStable(restore);
  restore();
}
export async function chooseHanddrawnRoutes() {
  const session = getActiveAppSession();
  if (session.mode !== 'cloud' || !session.dataOwnerId || isAppSessionBoundaryPending()) throw Error('请先登录路由所属的 Cindy 账号');
  const choice = await dialog.showOpenDialog({title:'导入手绘版模型路由', properties:['openFile'], filters:[{name:'Cindy 路由',extensions:['json']}]});
  if (choice.canceled) return null;
  const current = getActiveAppSession();
  if (isAppSessionBoundaryPending() || current.generation !== session.generation || current.dataOwnerId !== session.dataOwnerId) throw Error('账号已切换，请重新导入');
  const bytes = readBoundedFileNoFollowSync(choice.filePaths[0], 2 * 1024 * 1024);
  if (!bytes) throw Error('无法读取路由文件');
  const data = JSON.parse(bytes.toString('utf8'));
  if (data?.format !== 'cindy-handdrawn-routes-v1' || data.owner !== dataOwnerStorageKey(session.dataOwnerId) || !Array.isArray(data.config?.routes)) throw Error('路由文件与当前账号不匹配');
  return mergeRoutes(readStoredModelGroupsConfig(), data.config);
}
