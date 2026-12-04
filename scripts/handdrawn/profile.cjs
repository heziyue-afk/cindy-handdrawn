const fs = require('node:fs');
const path = require('node:path');

function configureProfile(app, env = process.env) {
  delete env.CINDY_HANDDRAWN_SYNC_ROOT;
  delete env.CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT;
  if (env.CINDY_HANDDRAWN_PROFILE_MODE !== 'shared') return;
  env.XDT_DISABLE_GLOBAL_SHORTCUTS = '1';

  // Remember the installation's choice across normal shortcuts and release changes.
  if (env.PEACH_ROOT && fs.existsSync(path.join(env.PEACH_ROOT, 'use-independent-profile'))) {
    env.CINDY_HANDDRAWN_PROFILE_MODE = 'independent';
    return;
  }
  env.CINDY_HANDDRAWN_SYNC_ROOT = path.join(app.getPath('appData'), 'Cindy');
}

module.exports = { configureProfile };
