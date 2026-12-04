// Run with Electron, not Node. Uses a blank, offscreen window and synthetic rows only.
const {app, BrowserWindow} = require('electron');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const ts = require(process.env.HANDDRAWN_QA_TYPESCRIPT || 'typescript');
const source = path.resolve(__dirname, '../../apps/desktop/src/renderer/components/sidebar');
const script = ts.transpile(fs.readFileSync(path.join(source, 'handdrawnSessionFrame.ts'), 'utf8')
  .replace('export function watchHanddrawn', 'function watchHanddrawn'), {target: ts.ScriptTarget.ES2022});
const css = fs.readFileSync(path.join(source, 'handdrawnSessionFrame.css'), 'utf8');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'cindy-sidebar-motion-'));
app.setPath('userData', scratch);
app.whenReady().then(async () => {
  const win = new BrowserWindow({show: false, width: 570, height: 500,
    webPreferences: {sandbox: true, offscreen: true, backgroundThrottling: false}});
  await win.loadURL('about:blank');
  const evaluate = code => win.webContents.executeJavaScript(code);
  const tick = () => new Promise(resolve => setTimeout(resolve, 32));
  await evaluate("document.documentElement.dataset.theme='d92864b9fa92b515766d7a49ef9844d2-local';" +
    "document.body.innerHTML='<aside style=\"position:relative;width:225px\"><section style=\"height:190px;overflow:auto\">'+Array.from({length:12},(_,i)=>'<div data-sidebar-session-row data-session-id=\"s'+i+'\" style=\"height:42px;position:relative\"></div>').join('')+'</section></aside>';" +
    "window.pane=document.querySelector('aside');window.rows=()=>[...pane.querySelectorAll('[data-session-id]')];" +
    "window.select=i=>{for(const el of rows()){el.removeAttribute('aria-current');el.replaceChildren()}const el=rows()[i];el.setAttribute('aria-current','page');el.innerHTML='<span data-peach-session-outline></span>'};" +
    "window.flying=()=>!!pane.querySelector('[data-peach-session-glider]');select(0);" + script +
    ';window.dispose = watchHanddrawnSessionFrame(pane);void 0');
  for (const theme of ['d92864b9fa92b515766d7a49ef9844d2-local', '4b7d8f5592caeec44acbf155adabade0-local']) {
    await evaluate('document.documentElement.dataset.theme=' + JSON.stringify(theme));
    await evaluate('if(!document.querySelector("style")){const s=document.createElement("style");s.textContent=' + JSON.stringify(css) + ';document.head.append(s)}');
    await tick(); await evaluate('select(1)'); await tick();
    assert.equal(await evaluate('flying()'), true, 'selection after late theme CSS');
    await evaluate('select(2)'); await tick(); await evaluate("document.querySelector('section').scrollTop+=6"); await tick();
    assert.equal(await evaluate('flying()'), true, 'visible destination after scrolling');
    // Start the remount case from a landed row, not a possible not-yet-painted retarget.
    await new Promise(resolve => setTimeout(resolve, 340));
    await evaluate('select(0)'); await tick(); await evaluate('rows()[0].replaceWith(rows()[0].cloneNode(true))'); await tick();
    assert.equal(await evaluate('flying()'), true, 'React replacement of selected row');
    await new Promise(resolve => setTimeout(resolve, 440));
    assert.equal(await evaluate("!flying() && getComputedStyle(rows()[0].querySelector('span')).display!=='none'"), true, 'only the persistent outline after landing');
  }
  // Cold sidebar with the actual layout contract: a scrollport enclosing independently
  // clipped project groups. Test the visible path, not just the existence of an animation.
  await evaluate(`dispose();
    pane.innerHTML='<section style="height:180px;overflow:auto"><div style="overflow:hidden"><div data-sidebar-session-row data-session-id="a" style="height:42px"></div></div><div style="height:35px"></div><div style="overflow:hidden"><div data-sidebar-session-row data-session-id="b" style="height:42px"></div></div></section>';
    window.dispose=watchHanddrawnSessionFrame(pane);
    window.metrics=()=>{const g=pane.querySelector('[data-peach-session-glider]'); if(!g)return null;
      const a=g.getAnimations()[0];return {clip:g.parentElement.clientHeight, start:a.effect.getKeyframes()[0].transform, duration:a.effect.getTiming().duration};};
    select(0);`);
  const cold = await evaluate('metrics()');
  assert.ok(cold && cold.duration <= 150, 'first selection without a previous row has a short arrival');
  await new Promise(resolve => setTimeout(resolve, 310));
  await evaluate('select(1)');
  const cross = await evaluate('metrics()');
  assert.equal(cross?.clip, 180, 'flight is visible across the scrollport, not only the destination group');
  const dy = await evaluate('new DOMMatrix(metrics().start).m42');
  assert.ok(Math.abs(dy + 77) < 1, 'travel starts on the old row across two clipped groups');
  await new Promise(resolve => setTimeout(resolve, 340));
  await evaluate('dispose();window.dispose=watchHanddrawnSessionFrame(pane);void 0');
  await tick();
  assert.ok(await evaluate('flying()'), 'already-selected row on cold sidebar mount receives an arrival');
  await new Promise(resolve => setTimeout(resolve, 310));
  assert.equal(await evaluate('flying()'), false, 'arrival releases its overlay');
  await evaluate(`const twin=rows()[0].cloneNode(true);twin.style.height='28px';pane.querySelector('section').append(twin);
    twin.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    select(0);twin.setAttribute('aria-current','page');twin.innerHTML='<span data-peach-session-outline></span>';`);
  assert.equal(await evaluate("pane.querySelector('[data-peach-session-glider]').clientHeight"), 28, 'clicked copy owns the route');
  await new Promise(resolve => setTimeout(resolve, 340));
  win.webContents.debugger.attach();
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {features:[{name:'prefers-reduced-motion', value:'reduce'}]});
  await tick(); await evaluate('select(1)'); await tick();
  assert.equal(await evaluate("!flying() && getComputedStyle(rows()[1].querySelector('span')).display==='block'"), true, 'reduced motion keeps the still outline');
  win.webContents.debugger.detach();
  win.destroy(); console.log('PASS handdrawn frame, cold restore, cross-project/duplicate rows and reduced motion');
}).then(() => app.exit(0)).catch(e => {console.error(e);app.exit(1);});
