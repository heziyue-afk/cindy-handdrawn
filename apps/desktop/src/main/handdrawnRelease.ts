const releases = 'https://github.com/heziyue-afk/cindy-handdrawn/releases/download';
export const handdrawnAssetsBase = releases;
export function handdrawnFeed(platformKey: string, beta: boolean): string {
  const prefix = platformKey === 'win32-x64' ? 'desktop-' : '';
  return `${releases}/handdrawn-feed/${prefix}manifest-${platformKey}${beta ? '-beta' : ''}.json`;
}

export function validHanddrawnManifest(value: unknown, platform: string, beta: boolean): boolean {
  if (!value || typeof value !== 'object') return false;
  const manifest = value as { product?: unknown; platform?: unknown; channel?: unknown;
    app?: { version?: unknown; installer?: Asset; hotfix?: Asset } };
  const version = manifest.app?.version;
  const channel = beta ? 'beta' : 'stable';
  if (manifest.product !== 'cindy-handdrawn-desktop' || manifest.channel !== channel
      || manifest.platform !== platform || typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) return false;
  const prefix = `desktop-${channel}-v${version}/cindy-handdrawn-${version}-${platform}`;
  const valid = (asset: Asset | undefined, suffix: string) => asset?.file === prefix + suffix
    && typeof asset.sha256 === 'string' && /^[a-f0-9]{64}$/.test(asset.sha256)
    && typeof asset.size === 'number' && Number.isSafeInteger(asset.size) && asset.size > 0;
  if (platform === 'darwin-arm64') return valid(manifest.app?.installer, '.dmg') && !manifest.app?.hotfix;
  return platform === 'win32-x64' && valid(manifest.app?.installer, '-Setup.exe') && valid(manifest.app?.hotfix, '-hotfix.zip');
}
interface Asset { file?: unknown; sha256?: unknown; size?: unknown }
