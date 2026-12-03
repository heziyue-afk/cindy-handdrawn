const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const portrait = path.join(__dirname, 'signature/cindy-portrait.png');
const cutout = path.join(__dirname, 'signature/cindy-portrait-cutout.png');
const replacements = new Map([
  ['login/peach-splash.png', portrait],
  ['login/hero.png', cutout],
  ['login/hero@2x.png', cutout],
  ['head-image-light.png', portrait],
  ['head-image-dark.png', portrait],
  ['bot-presets/cindy.png', portrait],
  ['agent-island-cindy.png', portrait],
  ['cindy-share-character.jpg', portrait],
]);

function rendererPlugin(desktop) {
  const assetRoot = path.join(desktop, 'src/renderer/assets');
  return {
    name: 'peach-cindy-portrait',
    enforce: 'pre',
    resolveId(source, importer) {
      const [file, query] = source.split('?');
      const resolved = file.startsWith('@/assets/')
        ? path.join(assetRoot, file.slice('@/assets/'.length))
        : path.isAbsolute(file) ? file
          : file.startsWith('.') && importer ? path.resolve(path.dirname(importer), file) : null;
      if (!resolved) return;

      const replacement = replacements.get(path.relative(assetRoot, resolved).replaceAll('\\', '/'));
      if (replacement) return replacement.replaceAll('\\', '/') + (query ? `?${query}` : '');
    },
  };
}

function installCompanionPortrait(desktop) {
  const target = path.join(desktop, 'resources/companion-preset-avatars/cindy.png');
  const artwork = fs.readFileSync(portrait);
  if (fs.existsSync(target) && fs.readFileSync(target).equals(artwork)) return;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const next = `${target}.${randomUUID()}.part`;
  fs.writeFileSync(next, artwork, { flag: 'wx' });
  fs.renameSync(next, target);
}

module.exports = { rendererPlugin, installCompanionPortrait };
