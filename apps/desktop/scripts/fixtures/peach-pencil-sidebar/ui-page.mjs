import assert from 'node:assert/strict';
import {inkChurn} from './ink-churn.mjs';
import sidebar from '../session-origin-sidebar/ui-page.mjs';
export default {...sidebar,name:'peach-pencil-sidebar',entry:'./fixture.tsx',
  cases:{default:{about:'Local ink in a real sidebar while unrelated messages stream'}},
  async check(page,ui){
    const rest=async locator=>{await locator.hover();await page.waitForFunction(el=>el.matches('[data-peach-hover]')||!!el.querySelector('[data-peach-hover]'),await locator.elementHandle(),{timeout:2500});};
    if(process.env.PEACH_INK_PERF==='1')await (await import('./ink-perf.mjs')).inkPerf(page);
    const current=page.locator('[data-session-id][aria-current=page]').first();
    const next=page.locator('[data-session-id]:not([aria-current=page])').first();
    await current.waitFor();await next.hover();
    assert.equal(await page.locator('#cindy-peach-interactions').count(),1);
    const churn=await inkChurn(page);console.log('STREAM_30_INK_PATHS',churn);assert.equal(churn,0);
    for(const row of [current,next])assert.equal(await row.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    await page.emulateMedia({reducedMotion:'no-preference'});
    const border=el=>getComputedStyle(el,'::after').borderImageSource;
    const strong=await current.evaluate(border);
    assert.match(strong,/image\/svg/);assert.equal(await next.evaluate(border),'none');
    const line=next.locator('.sidebar-title-marquee').first();
    const nibName=el=>getComputedStyle(el.querySelector('[data-peach-pen] mask path')).animationName;
    assert.equal(await line.evaluate(nibName),'peach-nib-write');
    assert.equal(await line.evaluate(el=>getComputedStyle(el,'::after').backgroundRepeat),'no-repeat');
    assert.equal(await line.evaluate(el=>getComputedStyle(el,'::after').backgroundSize),'100% 100%');
    const title=next.locator('.sidebar-title-marquee__ellipsis').first();
    assert.equal(await title.evaluate(el=>getComputedStyle(el).textDecorationLine),'none');
    const spacing=await line.evaluate(el=>{
      const label=el.querySelector('.sidebar-title-marquee__ellipsis').getBoundingClientRect();
      const pen=el.querySelector('[data-peach-pen]');
      return {gap:pen.getBoundingClientRect().top-label.bottom,time:parseInt(pen.style.getPropertyValue('--peach-pen-time'))};
    });
    assert.ok(spacing.gap>=3.5,JSON.stringify(spacing));assert.ok(spacing.time<=175);
    await ui.capture('row-pencil-clearance',{locator:next});
    const card=page.getByTestId('list-rows').locator('[data-session-id]:not([aria-current=page])').first();
    const label=card.locator('.sidebar-title-marquee').first();
    const idleBox=await label.boundingBox();
    await label.hover();await card.locator('[data-peach-pen]').waitFor();
    const activeBox=await label.boundingBox();assert.equal(activeBox.height,idleBox.height);
    const gaps=await card.evaluate(el=>{
      const t=el.querySelector('.sidebar-title-marquee__ellipsis').getBoundingClientRect(),p=el.querySelector('[data-peach-pen]').getBoundingClientRect(),s=el.querySelector('p')?.getBoundingClientRect();
      return [p.top-t.bottom,s?s.top-p.bottom:null];
    });
    assert.ok(gaps[0]>=3.5 && gaps[1]!==null && gaps[1]>=0,JSON.stringify(gaps));
    await card.locator('[data-peach-pen] mask path').evaluate(async e=>{await Promise.all(e.getAnimations().map(a=>a.finished))});
    await ui.capture('two-line-row',{locator:card});
    await page.evaluate(()=>{
      const bar=document.createElement('div');bar.id='peach-role-check';bar.style.cssText='position:fixed;right:10px;bottom:0;z-index:9999;background:white';
      for(const role of ['menuitem','option','tab','checkbox','treeitem']) {
        const el=document.createElement('button');el.setAttribute('role',role);el.innerText=role;bar.append(el);
      }
      document.body.append(bar);
    });
    for(const role of ['menuitem','option','tab','checkbox','treeitem']){
      const item=page.locator('#peach-role-check [role='+role+']');
      await rest(item);assert.equal(await item.evaluate(border),'none');
      assert.equal(await item.evaluate(nibName),'peach-nib-write');
      await item.evaluate(el=>el.setAttribute('aria-selected','true'));
      assert.equal(await item.evaluate(border),strong);
      assert.equal(await item.evaluate(el=>getComputedStyle(el,'::after').animationName),role==='checkbox'?'peach-draw-small':'peach-draw-frame');
      assert.equal(await item.evaluate(el=>getComputedStyle(el,'::after').backgroundImage),'none');
    }
    await page.locator('#peach-role-check').evaluate(el=>el.remove());await next.hover();
    await page.evaluate(()=>{
      const host=document.createElement('div');host.id='ink-nested-test';
      host.className='hover:bg-transparent';host.style.cssText='position:fixed;left:12px;bottom:16px;z-index:9999';
      host.innerHTML='<button>Account</button><button>Phone</button><button>Activity</button><button role="switch" aria-checked="false">Switch</button>';
      document.body.append(host);
    });
    const nested=page.locator('#ink-nested-test');
    const lineCount=()=>nested.evaluate(el=>[el,...el.querySelectorAll('*')].filter(x=>x.matches('[data-peach-pen]')?getComputedStyle(x).display!=='none':getComputedStyle(x,'::after').display!=='none'&&getComputedStyle(x,'::after').backgroundImage.includes('image/svg')).length);
    for(const index of [0,1,2,1,0,2,3,0]){
      const target=nested.locator('button').nth(index);
      if(index===3)await target.hover();else await rest(target);assert.equal(await lineCount(),index===3?0:1);
    }
    await page.mouse.move(0,0);assert.equal(await lineCount(),0);
    await nested.evaluate(el=>el.remove());
    const sw=page.getByRole('switch',{name:'测试关闭'});
    await sw.hover();
    for(const checked of [false,true]){
      if(checked) await sw.click();
      await page.waitForFunction(([el,on])=>el.getAttribute('aria-checked')===String(on) && (!on||getComputedStyle(el).backgroundColor==='rgb(253, 199, 195)'),[await sw.elementHandle(),checked]);
      const paint=await sw.evaluate(el=>{const hit=getComputedStyle(el,'::after');return [getComputedStyle(el).backgroundImage,hit.backgroundImage,hit.borderImageSource,hit.animationName]});
      if(checked) {
        assert.match(paint[0],/svg/);
        assert.equal(await sw.evaluate(el=>getComputedStyle(el).backgroundRepeat),'no-repeat');
      } else assert.equal(paint[0],'none');
      assert.deepEqual(paint.slice(1),['none','none','none']);
    }
    await sw.press('Space');assert.equal(await sw.getAttribute('aria-checked'),'false');
    const appearance=page.locator('#settings-tab-appearance'),general=page.locator('#settings-tab-general');
    for(const [active,idle] of [[appearance,general],[general,appearance],[appearance,general]]){
      await active.click();
      await page.waitForFunction(el=>el.getAttribute('aria-selected')==='true' && getComputedStyle(el).borderTopColor==='rgba(0, 0, 0, 0)',await active.elementHandle(),{timeout:3000});
      assert.equal(await active.evaluate(border),strong);
      assert.equal(await active.evaluate(el=>getComputedStyle(el,'::after').visibility),'visible');
      assert.equal(await active.evaluate(el=>getComputedStyle(el,'::after').animationName),'peach-draw-frame');
      assert.equal(await active.locator('[data-peach-frame]').count(),0);
      assert.equal(await idle.locator('[data-peach-frame]').count(),0);
      await rest(idle);
      assert.equal(await idle.evaluate(border),'none');
      assert.equal(await idle.evaluate(nibName),'peach-nib-write');
      assert.equal(await idle.evaluate(el=>getComputedStyle(el,'::after').backgroundSize),'100% 100%');
    }
    if(process.env.PEACH_FRAME_PREVIEW&&!(await page.locator('html').evaluate(el=>el.classList.contains('dark')))){
      const {join}=await import('node:path');
      const style=await page.addStyleTag({content:'[data-settings-navigation]>[aria-selected=true]::after{animation-play-state:paused!important;animation-fill-mode:both!important}'});
      await general.click();
      const samples=[];
      for(let i=0;i<=20;i++){
        samples.push(await general.evaluate((el,i)=>{const a=el.getAnimations({subtree:true}).find(a=>a.animationName==='peach-draw-frame');a.pause();a.currentTime=Number(a.effect.getComputedTiming().duration)*i/20;return getComputedStyle(el,'::after').clipPath;},i));
        await general.screenshot({path:join(process.env.PEACH_FRAME_PREVIEW,String(i).padStart(2,'0')+'.png')});
      }
      assert.equal(new Set(samples).size,21);
      await style.evaluate(el=>el.remove());await appearance.click();await rest(general);
    }
    await ui.capture('settings-hover-wave');
    const nib=general.locator('[data-peach-pen] mask path');
    const seek=async fraction=>nib.evaluate((el,f)=>{
      const a=el.getAnimations()[0];a.pause();a.currentTime=Number(a.effect.getComputedTiming().duration)*f;
      return parseFloat(getComputedStyle(el).strokeDashoffset);
    },fraction);
    const offsets=[];for(const f of [.08,.5,.94])offsets.push(await seek(f));
    assert.ok(offsets[0]>.95&&offsets[1]<.55&&offsets[1]>.25&&offsets[2]<.06);
    if(process.env.PEACH_NIB_PREVIEW&&!(await page.locator('html').evaluate(el=>el.classList.contains('dark')))){
      const {join}=await import('node:path');
      for(let i=0;i<=18;i++){await seek(i/18);await general.screenshot({path:join(process.env.PEACH_NIB_PREVIEW,String(i).padStart(2,'0')+'.png')});}
    }
    await seek(1);
    const link=await page.evaluateHandle(()=>{const a=document.createElement('a');a.textContent='Hover link';a.href='#hover-test';a.className='underline hover:underline';a.id='hover-link-fixture';a.style.cssText='position:fixed;right:24px;bottom:12px';document.body.append(a);return a;});
    await rest(page.locator('#hover-link-fixture'));
    assert.deepEqual(await link.evaluate(el=>[getComputedStyle(el).textDecorationLine,getComputedStyle(el,'::after').backgroundSize]),['none','100% 100%']);
    await link.evaluate(el=>el.remove());
    await next.hover();
    await ui.capture('stable-ink');
    const chat=page.locator('#peach-chat-sample');
    const edges=chat.locator('.peach-chat-paper');
    assert.equal(await edges.count(),3);
    for(const edge of await edges.all()){
      const css=await edge.evaluate(el=>{const s=getComputedStyle(el);return [s.borderImageSource,s.borderTopColor,s.animationName,getComputedStyle(el,'::after').borderImageSource]});
      assert.match(css[0],/svg/);assert.deepEqual(css.slice(1),['rgba(0, 0, 0, 0)','none','none']);
    }
    assert.equal(await chat.getByText('普通回复保留留白。').evaluate(el=>getComputedStyle(el).borderImageSource),'none');
    await ui.capture('chat-paper');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await current.evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
    assert.equal(await current.evaluate(el=>getComputedStyle(el,'::after').transitionDuration),'0s');
    await page.evaluate(()=>{
      const p=document.createElement('p');p.id='ink-selection-sample';p.innerHTML='拖选 <b>ypgj</b> 文字，<em>波浪线</em>跟着选区自然换行。';p.style.cssText='position:fixed;top:40px;left:16px;width:146px;padding:8px;z-index:99999;user-select:text;background:var(--surface);font:16px/28px sans-serif';document.body.append(p);
    });
    const sample=page.locator('#ink-selection-sample');
    const [start,end]=await sample.evaluate(el=>[el.firstChild,el.lastChild].map((n,i)=>{const r=new Range();r.setStart(n,i?n.length-1:0);r.collapse(true);const b=r.getBoundingClientRect();return [b.x,b.y+b.height/2]}));
    assert.ok(end[1]>start[1]);
    await page.mouse.move(...start);await page.mouse.down();await page.mouse.move(...end,{steps:16});await page.mouse.up();
    assert.ok(await sample.evaluate(el=>getSelection().containsNode(el.firstChild,true)&&getSelection().toString().length>10));
    const selection=await sample.evaluate(el=>{const s=getComputedStyle(el,'::selection');return [s.textDecorationLine,s.textDecorationStyle,s.backgroundColor]});
    await page.waitForSelector('[data-peach-selection-ink] path');
    assert.equal(selection[2],'rgba(0, 0, 0, 0)');
    const lines=await page.locator('[data-peach-selection-ink] path').getAttribute('d');
    assert.ok(lines.split('M').length-1>=2&&lines.split('M').length-1<=4);
    await ui.capture('selection-wave',{locator:sample});
    await page.emulateMedia({reducedMotion:'no-preference'});
    for(const [a,b] of [[start,end],[end,start]]){
      await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b,{steps:8});await page.mouse.up();
      await page.waitForSelector('[data-peach-selection-ink] path');
      const settled=await page.locator('[data-peach-selection-ink] path').evaluate(async el=>{
        await new Promise(r=>setTimeout(r,110));const d=el.getAttribute('d');
        await new Promise(r=>setTimeout(r,90));return d===el.getAttribute('d')&&d.split('M').length>2;
      });
      assert.ok(settled);
    }
    await page.locator('#ink-selection-sample').evaluate(el=>{getSelection().removeAllRanges();el.remove()});
    await page.waitForSelector('[data-peach-selection-ink]',{state:'detached'});
  }
};
