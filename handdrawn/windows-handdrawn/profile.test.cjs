const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { configureProfile } = require('./profile.cjs');

const app = { getPath: name => {
  assert.equal(name, 'appData');
  return path.join(path.sep, 'sandbox');
} };

test('shared tasks use the official database root while keeping an independent login', () => {
  const env = {
    CINDY_HANDDRAWN_PROFILE_MODE: 'shared',
    XDT_USER_DATA_DIR: 'handdrawn-profile',
    XDT_ISOLATED: '1',
    XDT_DEVICE_ID_OVERRIDE: 'handdrawn-device',
  };
  configureProfile(app, env);
  assert.equal(env.CINDY_HANDDRAWN_SYNC_ROOT, path.join(path.sep, 'sandbox', 'Cindy'));
  assert.equal(env.XDT_USER_DATA_DIR, 'handdrawn-profile');
  assert.equal(env.XDT_ISOLATED, '1');
  assert.equal(env.XDT_DEVICE_ID_OVERRIDE, 'handdrawn-device');
});

test('the old data entry clears the shared database and media paths', () => {
  const env = {
    CINDY_HANDDRAWN_PROFILE_MODE: 'independent',
    CINDY_HANDDRAWN_SYNC_ROOT: 'official-profile',
    CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT: 'official-profile',
    XDT_USER_DATA_DIR: 'handdrawn-profile',
  };
  configureProfile(app, env);
  assert.equal(env.CINDY_HANDDRAWN_SYNC_ROOT, undefined);
  assert.equal(env.CINDY_HANDDRAWN_ACTIVE_MEDIA_ROOT, undefined);
  assert.equal(env.XDT_USER_DATA_DIR, 'handdrawn-profile');
});
