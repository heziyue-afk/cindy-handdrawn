// Count actual decoration DOM churn while an unrelated message streams.
export async function inkChurn(page) {
  return page.evaluate(async () => {
    const text=document.createTextNode('0'), block=document.createElement('p');
    block.append(text);document.body.append(block);
    let paths=0;
    const mo=new MutationObserver(records=>{for(const m of records)for(const n of m.addedNodes)if(n instanceof SVGPathElement && n.hasAttribute('data-mark'))paths++;});
    mo.observe(document.documentElement,{childList:true,subtree:true});
    const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    for(let i=0;i<30;i++){text.data=String(i+1);await tick();}
    await tick(); await tick();mo.disconnect();block.remove();return paths;
  });
}
