// The GUI launcher focuses an existing window, so wait for the old process to exit first.
const { spawn } = require('node:child_process');
const [oldPid, launcher] = process.argv.slice(2);
const poll = setInterval(() => {
  try { process.kill(Number(oldPid), 0); return; }
  catch (error) { if (error.code !== 'ESRCH') throw error; }
  clearInterval(poll);
  const args = process.env.CINDY_HANDDRAWN_PROFILE_MODE === 'independent' ? ['--independent'] : [];
  const next = spawn(launcher, args, {stdio: 'ignore', windowsHide: true, detached: true});
  next.once('error', error => { console.error('Handdrawn launcher:', error.message); process.exitCode = 1; });
  next.once('exit', code => { if (code) { console.error('Handdrawn launcher exit:', code); process.exitCode = 1; } });
}, 250);
