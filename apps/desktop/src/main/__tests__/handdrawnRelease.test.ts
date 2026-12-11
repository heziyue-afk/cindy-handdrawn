import { expect, it } from 'vitest';
import { handdrawnFeed, validHanddrawnManifest } from '../handdrawnRelease';
const platform = 'darwin-arm64';
const version = '0.1.172';
const installer = {file:'desktop-stable-v0.1.172/cindy-handdrawn-0.1.172-darwin-arm64.dmg',size:123,sha256:'f'.repeat(64)};
const manifest = {product:'cindy-handdrawn-desktop',channel:'stable',platform,app:{version,installer}};
it('offers only the handdrawn installer for the selected Mac channel', () => {
  expect(validHanddrawnManifest(manifest,platform,false)).toBe(true);
  expect(validHanddrawnManifest(manifest,platform,true)).toBe(false);
  expect(validHanddrawnManifest({app:{version,installer}},platform,false)).toBe(false);
  expect(validHanddrawnManifest({...manifest,app:{version,installer,hotfix:installer}},platform,false)).toBe(false);
  expect(validHanddrawnManifest({...manifest,app:{version,installer:{...installer,file:'https://other.test/app.dmg'}}},platform,false)).toBe(false);
});
it('keeps the native Windows feed separate from the legacy launcher', () => {
  expect(handdrawnFeed('win32-x64',false)).toMatch(/desktop-manifest-win32-x64\.json$/);
  expect(handdrawnFeed(platform,true)).toMatch(/manifest-darwin-arm64-beta\.json$/);
});
