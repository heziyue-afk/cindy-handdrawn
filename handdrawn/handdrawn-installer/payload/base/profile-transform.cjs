function replace(source, from, to, id) {
  if (!source.includes(from)) throw new Error('Handdrawn profile integration changed: ' + id);
  return source.replace(from, to);
}

function transformProfile(source, id) {
  const file = id.replaceAll('\\', '/');
  if (!file.includes('/src/main/')) return;
  if (file.endsWith('/localDb/index.ts')) {
    return transformDatabase(source, file);
  }
  if (file.endsWith('/bootstrap-electron.ts')) {
    return replace(source.replaceAll('\r\n', '\n'),
      "if (!app.isPackaged) {\n  const cdpPortOverride",
      "if (!app.isPackaged && !process.env.CINDY_HANDDRAWN_SYNC_ROOT) {\n  const cdpPortOverride", file);
  }
  if (file.endsWith('/scheduler-host/index.desktop.ts')) {
    return replace(source,
      "isPassive: () => !app.isPackaged && process.env.XDT_SCHEDULER_PASSIVE === '1',",
      "isPassive: () => !app.isPackaged && (process.env.XDT_SCHEDULER_PASSIVE === '1' || Boolean(process.env.CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT)),", file);
  }
  if (file.endsWith('/cindy-media/blobStore.desktop.ts')) {
    return replace(source, "getUserDataDir: () => app.getPath('userData')", [
      'getUserDataDir: (scope) =>',
      "  scope === 'blobs' && process.env.CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT",
      '    ? process.env.CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT',
      "    : app.getPath('userData')",
    ].join('\n'), file);
  }
  if (file.endsWith('/cindy-media/blobStore.ts')) {
    for (const [from, to] of [
      ['getUserDataDir(): string;', 'getUserDataDir(scope: BlobScope): string;'],
      ["path.join(getUserDataDir(), 'cindy-media', scope)", "path.join(getUserDataDir(scope), 'cindy-media', scope)"],
      ['function resolveUserDataRoot()', 'function resolveUserDataRoot(scope: BlobScope)'],
      ['fs.realpath(getUserDataDir())', 'fs.realpath(getUserDataDir(scope))'],
      ['await resolveUserDataRoot();', 'await resolveUserDataRoot(scope);'],
      ['await resolveUserDataRoot();', 'await resolveUserDataRoot(scope);'],
    ]) source = replace(source, from, to, file);
    return source;
  }
}

function transformDatabase(source, id) {
  source = source.replaceAll('\r\n', '\n');
  source = replace(source, "import { userDataPath } from '../userDataPath.js';", [
    "import { userDataPath } from '../userDataPath.js';",
    "import { getActiveAppSession as handdrawnAccount } from '../appSessionState.js';",
  ].join('\n'), id);
  source = replace(source, '  return ownerDatabasePath(userDataPath(), userId);', [
    '  const local = ownerDatabasePath(userDataPath(), userId);',
    '  const root = process.env.CINDY_HANDDRAWN_SYNC_ROOT;',
    '  const account = handdrawnAccount();',
    "  if (!root || account.mode !== 'cloud' || account.dataOwnerId !== userId || !/^[A-Za-z0-9_-]+$/.test(userId)) return local;",
    '  const official = ownerDatabasePath(root, userId);',
    '  try {',
    '    return fs.lstatSync(official).isFile() ? official : local;',
    '  } catch (error) {',
    "    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return local;",
    '    throw error;',
    '  }',
  ].join('\n'), id);
  source = replace(source, '  const passiveSharedUserData = ', [
    '  const sharesOfficialDb = filePath !== ownerDatabasePath(userDataPath(), userId);',
    '  const passiveSharedUserData = sharesOfficialDb || ',
  ].join('\n'), id);
  source = replace(source, '  _currentDbPath = filePath;', [
    '  _currentDbPath = filePath;',
    '  if (sharesOfficialDb && process.env.CINDY_HANDDRAWN_SYNC_ROOT) {',
    '    process.env.CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT = process.env.CINDY_HANDDRAWN_SYNC_ROOT;',
    '  }',
  ].join('\n'), id);
  source = replace(source, '  _currentDbPath = null;', [
    '  _currentDbPath = null;',
    '  delete process.env.CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT;',
  ].join('\n'), id);
  return source;
}

module.exports = { transformProfile };
