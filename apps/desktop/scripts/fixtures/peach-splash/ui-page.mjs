import assert from 'node:assert/strict';
export default { name:'peach-splash',entry:'../peach-pencil-sidebar/splash-fixture.tsx',viewport:{width:980,height:640},
  real:'Cold-start brand stage and handoff',notCovered:'Native startup, loading progress and authentication',cases:{default:{about:'Peach Cindy splash'}},
  async check(page,ui){
    const portrait=page.getByTestId('login-brand-hero');
    await portrait.evaluate(el=>el.decode());
    assert.equal(await portrait.evaluate(el=>el.naturalWidth),1024);
    assert.equal(await portrait.evaluate(el=>getComputedStyle(el).borderRadius),'50%');
    const mark=await page.getByTestId('login-brand-wordmark').evaluate(async el=>{
      await el.decode();
      const c=document.createElement('canvas');c.width=el.naturalWidth;c.height=el.naturalHeight;
      const ctx=c.getContext('2d');ctx.drawImage(el,0,0);
      const counts=new Map(),data=ctx.getImageData(0,0,c.width,c.height).data;
      for(let i=0;i<data.length;i+=4){if(data[i+3]!==255)continue;const rgb=data.slice(i,i+3).join(',');counts.set(rgb,1+(counts.get(rgb)||0));}
      return {dark:document.documentElement.classList.contains('dark'),w:c.width,h:c.height,top:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0])};
    });
    assert.deepEqual([mark.w,mark.h],[1024,349]);
    assert.deepEqual(mark.top,mark.dark?['247,191,189','235,148,153']:['174,71,89','239,150,146']);
    await ui.capture('peach-startup');
  }};
