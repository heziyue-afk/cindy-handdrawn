import path from 'node:path';
import { existsSync, writeFileSync } from 'node:fs';
import { inspectCindyFile } from '../cindy-files/cindyFilesCore';
import { getLocalThemesDir } from './loader';
import { installThemePackage } from './packages';

export async function prepareHanddrawnTheme() {
  const target = getLocalThemesDir();
  const marker = path.join(target, '.handdrawn-peach-v1');
  if (existsSync(marker) && existsSync(path.join(target, '.packages', 'installed.json'))) return;
  const theme = await inspectCindyFile(path.join(process.resourcesPath, 'peach.cindy'));
  if (theme.type !== 'theme') throw new Error('Bundled handdrawn theme is invalid');
  await installThemePackage(theme, target);
  writeFileSync(marker, theme.packageSha256);
}
