const path = require('node:path');

function configureProfile(app, env = process.env) {
  delete env.CINDY_HANDDRAWN_SYNC_ROOT;
  delete env.CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT;
  if (env.CINDY_HANDDRAWN_PROFILE_MODE !== 'shared') return;
  // Authentication and its encryption stay in the handdrawn profile.
  env.CINDY_HANDDRAWN_SYNC_ROOT = path.join(app.getPath('appData'), 'Cindy');
  env.XDT_DISABLE_GLOBAL_SHORTCUTS = '1';
}

module.exports = { configureProfile };
