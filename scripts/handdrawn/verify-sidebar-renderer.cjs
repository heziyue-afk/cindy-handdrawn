// A directory can contain many old hashed chunks. Only assets reachable from the
// shipped entry count. The seed and prepared runtime must satisfy the same contract.
const fs = require('node:fs');
const path = require('node:path');
function verifySidebarRenderer(page) {
  const entries = [...fs.readFileSync(path.join(page, 'index.html'), 'utf8').matchAll(/<script\b[^>]*type="module"[^>]*src="\.\/assets\/([\w.-]+\.js)"/g)];
  if (entries.length !== 1) throw Error('Expected one sidebar renderer entry in ' + page);
  const seen = new Set(), todo = [entries[0][1]];
  let watcher = false, sheet = false;
  while (todo.length) {
    const name = todo.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    const file = path.join(page, 'assets', name);
    const data = fs.readFileSync(file, 'utf8');
    if (name.endsWith('.css')) { sheet ||= data.includes('--peach-session-ink'); continue; }
    watcher ||= data.includes('data-peach-session-glider') && data.includes('cold-arrival') && data.includes('row-travel');
    for (const m of data.matchAll(/(?:assets\/|\.\/)([\w.-]+\.(?:js|css))(?=["'`])/g)) {
      if (!seen.has(m[1]) && fs.existsSync(path.join(page, 'assets', m[1]))) todo.push(m[1]);
    }
  }
  if (!watcher || !sheet) throw Error('Active renderer lacks the cold-start sidebar motion or ink: ' + page);
}
module.exports = { verifySidebarRenderer };
if (require.main === module) for (const dir of process.argv.slice(2)) verifySidebarRenderer(dir);
