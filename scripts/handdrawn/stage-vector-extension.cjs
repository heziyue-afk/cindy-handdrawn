const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');

// GitHub source archives can contain a Git LFS pointer instead of the Windows DLL.
module.exports = async function stageVectorExtension(candidate, previous, commit) {
  const relative = 'apps/desktop/native/sqlite-vec/win32-x64/vec0.dll';
  const file = path.join(candidate, relative);
  const data = fs.readFileSync(file);
  if (data.subarray(0, 2).toString() === 'MZ') return;
  const pointer = /^version https:\/\/git-lfs.github.com\/spec\/v1\noid sha256:([0-9a-f]{64})\nsize (\d+)\s*$/.exec(data.toString().replaceAll('\r', ''));
  if (!pointer) throw Error('Unknown sqlite-vec artifact');
  const matches = bytes => bytes.length === Number(pointer[2]) &&
    crypto.createHash('sha256').update(bytes).digest('hex') === pointer[1];
  const oldFile = path.join(previous, relative);
  let bytes = fs.existsSync(oldFile) ? fs.readFileSync(oldFile) : Buffer.alloc(0);
  if (!matches(bytes)) {
    const url = 'https://media.githubusercontent.com/media/makecindy/cindy/' + commit + '/' + relative;
    const response = await fetch(url, {signal: AbortSignal.timeout(90000)});
    if (!response.ok) throw Error('Could not download sqlite-vec: HTTP ' + response.status);
    bytes = Buffer.from(await response.arrayBuffer());
    if (!matches(bytes)) throw Error('sqlite-vec integrity mismatch');
  }
  fs.writeFileSync(file, bytes);
};
