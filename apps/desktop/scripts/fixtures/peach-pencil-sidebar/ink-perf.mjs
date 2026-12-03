// Opt-in Electron probe. Replay the same pointer path, selections and stream in every run.
export async function inkPerf(page){
  const c=await page.context().newCDPSession(page);await c.send('Performance.enable');
  const metrics=async()=>Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  await page.evaluate(()=>{
    const root=document.createElement('div');root.id='ink-perf';root.style.cssText='position:fixed;inset:0;z-index:99999;background:var(--surface);display:flex';
    const nav=document.createElement('div'),chat=document.createElement('div');
    nav.style.cssText='width:230px;height:100%;overflow:hidden';chat.style.cssText='width:340px;height:100%;overflow:auto';
    for(let i=0;i<100;i++){const r=document.createElement('div');r.className='hover:bg-transparent';r.innerHTML='<button style="height:28px;width:180px" role="tab">Session '+i+'</button><button>...</button>';nav.append(r);}
    for(let i=0;i<200;i++){const m=document.createElement('div');m.className='peach-chat-paper rounded-xl border';m.innerHTML='<p>Message <a href="#test">link</a></p>';chat.append(m);}
    root.append(nav,chat);document.body.append(root);
  });
  try{
    for(const motion of ['no-preference','reduce']){
      await page.emulateMedia({reducedMotion:motion});
      for(let pass=0;pass<3;pass++){
        let paints=0;const trace=({value})=>{paints+=value.filter(e=>e.name==='Paint'&&e.ph==='X').length;};
        c.on('Tracing.dataCollected',trace);await c.send('Tracing.start',{categories:'devtools.timeline',transferMode:'ReportEvents'});
        const before=await metrics(),[samples]=await Promise.all([page.evaluate(async()=>{
          const root=document.querySelector('#ink-perf'),buttons=root.querySelectorAll('[role=tab]'),message=root.lastChild.lastChild.firstChild.firstChild;
          const gaps=[];let last=0;
          for(let i=0;i<80;i++){const now=await new Promise(requestAnimationFrame);if(last)gaps.push(now-last);last=now;
            if(i%4===0){buttons[(i/4+9)%10].setAttribute('aria-selected','false');buttons[i/4%10].setAttribute('aria-selected','true');}
            message.data='Streaming '+i;
          }
          return gaps;
        }), (async()=>{for(let i=0;i<40;i++){await page.mouse.move(i%2?65:195,14+28*(i%10));await page.waitForTimeout(21);}})()]);
        const after=await metrics();
        const done=new Promise(r=>c.once('Tracing.tracingComplete',r));await c.send('Tracing.end');await done;c.off('Tracing.dataCollected',trace);
        console.log('INK_PERF',JSON.stringify({motion,pass,paints,styleMs:+((after.RecalcStyleDuration-before.RecalcStyleDuration)*1000).toFixed(1),layoutMs:+((after.LayoutDuration-before.LayoutDuration)*1000).toFixed(1),slow:samples.filter(x=>x>25).length,p95:samples.sort((a,b)=>a-b)[Math.floor(samples.length*.95)]}));
      }
    }
  }finally{await page.evaluate(()=>document.querySelector('#ink-perf')?.remove());await page.emulateMedia({reducedMotion:'no-preference'});await c.detach();}
}
