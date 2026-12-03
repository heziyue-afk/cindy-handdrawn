const fs = require('node:fs');

// Stage only the handdrawn main-window preload, including builds from future tags.
module.exports = function wireFlamePreload(file) {
  let source = fs.readFileSync(file, 'utf8');
  for (const channel of ['update-get-status', 'update-status', 'update-check-now', 'update-relaunch', 'update-relaunch-auto']) {
    const target = JSON.stringify('handdrawn:' + channel);
    if (source.includes(target)) continue;
    const literal = JSON.stringify(channel);
    if (source.split(literal).length !== 2) throw Error('Unsupported preload channel ' + channel);
    source = source.replace(literal, target);
  }
  fs.writeFileSync(file, source);
};
