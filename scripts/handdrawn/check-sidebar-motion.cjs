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
    ';watchHanddrawnSessionFrame(pane);void 0');
  for (const theme of ['d92864b9fa92b515766d7a49ef9844d2-local', '4b7d8f5592caeec44acbf155adabade0-local']) {
    await evaluate('document.documentElement.dataset.theme=' + JSON.stringify(theme));
    await evaluate('if(!document.querySelector("style")){const s=document.createElement("style");s.textContent=' + JSON.stringify(css) + ';document.head.append(s)}');
    await tick(); await evaluate('select(1)'); await tick();
    assert.equal(await evaluate('flying()'), true, 'selection after late theme CSS');
    await evaluate('select(2)'); await tick(); await evaluate("document.querySelector('section').scrollTop+=6"); await tick();
    assert.equal(await evaluate('flying()'), true, 'visible destination after scrolling');
    await evaluate('select(0)'); await tick(); await evaluate('rows()[0].replaceWith(rows()[0].cloneNode(true))'); await tick();
    assert.equal(await evaluate('flying()'), true, 'React replacement of selected row');
    await new Promise(resolve => setTimeout(resolve, 440));
    assert.equal(await evaluate("!flying() && getComputedStyle(rows()[0].querySelector('span')).display!=='none'"), true, 'only the persistent outline after landing');
  }
  win.destroy(); console.log('PASS handdrawn frame in both palettes');
}).then(() => app.exit(0)).catch(e => {console.error(e);app.exit(1);});
