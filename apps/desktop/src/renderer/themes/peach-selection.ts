// Draw once per visible line, not once per inline element or glyph. No idle RAF loop.
export function watchPeachSelection(){
  const ac=new AbortController(),options={passive:true,capture:true,signal:ac.signal};
  const media=matchMedia('(forced-colors: active)'),ns='http://www.w3.org/2000/svg';
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let svg:SVGSVGElement|undefined,frame=0,strokeFrame=0,last='',drag=false,justReleased=0,snap=false;
  let tip:{anchor:Node|null;offset:number;y:number;x:number;reverse:boolean}|undefined;
  const clear=()=>{cancelAnimationFrame(strokeFrame);tip=undefined;svg?.remove();svg=undefined;last='';delete document.documentElement.dataset.peachSelection;};
  function paint(){
    frame=0;const sel=getSelection();
    if(!sel||sel.isCollapsed||!sel.rangeCount||media.matches||document.activeElement?.matches('input,textarea')){clear();return;}
    const range=sel.getRangeAt(0);
    const root=range.commonAncestorContainer.nodeType===1?range.commonAncestorContainer as Element:range.commonAncestorContainer.parentElement;
    if(!root){clear();return;}
    let x0=0,y0=0,x1=innerWidth,y1=innerHeight;
    for(let p:Element|null=root;p&&p!==document.documentElement;p=p.parentElement){
      const s=getComputedStyle(p);
      if(s.overflowX==='visible'&&s.overflowY==='visible')continue;
      const b=p.getBoundingClientRect();if(s.overflowX!=='visible'){x0=Math.max(x0,b.left);x1=Math.min(x1,b.right);}
      if(s.overflowY!=='visible'){y0=Math.max(y0,b.top);y1=Math.min(y1,b.bottom);}
    }
    const rects=Array.from(range.getClientRects());
    if(rects.length>1800){clear();return;} // Very large selections use Chromium's native wave.
    const lines:{l:number;r:number;y:number}[]=[];
    for(const b of rects.filter(b=>b.width>.5&&b.height>3&&b.height<65&&b.bottom>=y0&&b.bottom<=y1+1).sort((a,b)=>a.bottom-b.bottom||a.left-b.left)){
      const l=Math.max(x0,b.left),r=Math.min(x1,b.right);
      if(r<=l)continue;
      const y=Math.min(y1-2,b.bottom-1.4);
      const row=lines.find(a=>Math.abs(a.y-y)<4&&l<=a.r+4&&r>=a.l-4);
      if(row){row.l=Math.min(row.l,l);row.r=Math.max(row.r,r);row.y=Math.max(row.y,y);}else lines.push({l,r,y});
    }
    if(!lines.length){clear();return;}
    const key=lines.map(a=>[a.l,a.r,a.y].map(n=>n.toFixed(1)).join(',')).join(';');
    if(key===last&&svg?.isConnected&&!snap)return;
    last=key;
    if(!svg){svg=document.createElementNS(ns,'svg');svg.setAttribute('aria-hidden','true');svg.dataset.peachSelectionInk='';svg.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483646;overflow:hidden;color:var(--focus-ring)';document.body.append(svg);}
    // The wave is anchored to the viewport x-coordinate, so extending the selection
    // backwards never restarts its phase. One batched path for all visible lines.
    const at=(x:number,y:number)=>y+1.32*Math.sin(x*.46)+.32*Math.sin(x*.19+.8);
    const segment=({l,r,y}:typeof lines[number])=>{if(r<=l)return '';let d='M'+l.toFixed(1)+' '+at(l,y).toFixed(1);for(let x=2*Math.floor(l/2)+2;x<r;x+=2)d+='L'+x+' '+at(x,y).toFixed(1);return d+'L'+r.toFixed(1)+' '+at(r,y).toFixed(1);};
    let path=svg.firstElementChild;if(!path){path=document.createElementNS(ns,'path');path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.25');path.setAttribute('stroke-linejoin','round');path.setAttribute('stroke-linecap','round');svg.append(path);}
    cancelAnimationFrame(strokeFrame);
    const backwards=sel.focusNode===range.startContainer&&sel.focusOffset===range.startOffset;
    const line=backwards?lines[0]:lines[lines.length-1];
    const reverse=backwards!==(getComputedStyle(root).direction==='rtl');
    const end=reverse?line.l:line.r,origin=reverse?line.r:line.l,sign=reverse?-1:1;
    const same=tip&&tip.anchor===sel.anchorNode&&tip.offset===sel.anchorOffset&&tip.reverse===reverse&&Math.abs(tip.y-line.y)<3;
    let from=same&&tip?tip.x:origin;
    const moving=!snap&&!reduce.matches&&(drag||performance.now()-justReleased<120);
    snap=false;
    if(!moving||(end-from)*sign<=0)from=end;
    else from=end-sign*Math.min(24,Math.abs(end-from),line.r-line.l);
    const pen=tip={anchor:sel.anchorNode,offset:sel.anchorOffset,y:line.y,x:from,reverse};
    const settled=lines.filter(a=>a!==line).map(segment).join('');
    const draw=(x:number)=>{pen.x=x;path!.setAttribute('d',settled+segment(reverse?{...line,l:x}:{...line,r:x}));};
    draw(from);document.documentElement.dataset.peachSelection='';
    svg.querySelector('[data-peach-selection-nib]')?.remove();
    if(from!==end){
      // Only the few pixels still under the moving pencil take extra pressure.
      // It lifts off as the endpoint settles; finished text keeps its original line.
      const nib=document.createElementNS(ns,'path');
      nib.dataset.peachSelectionNib='';nib.setAttribute('stroke','currentColor');nib.setAttribute('fill','none');nib.setAttribute('stroke-linecap','round');nib.setAttribute('pointer-events','none');svg.append(nib);
      const start=performance.now(),duration=32+Math.abs(end-from)*1.5;
      const advance=(now:number)=>{const t=Math.max(0,Math.min(1,(now-start)/duration)),x=t===1?end:from+(end-from)*(1-(1-t)**2);draw(x);
        if(t<1){const trail=Math.min(4.5,Math.abs(x-origin));nib.setAttribute('d',segment(reverse?{l:x,r:x+trail,y:line.y}:{l:x-trail,r:x,y:line.y}));nib.setAttribute('stroke-width',String(1.25+.65*(1-t)));nib.setAttribute('opacity',String(.62*(1-t)));strokeFrame=requestAnimationFrame(advance);}else nib.remove();};
      strokeFrame=requestAnimationFrame(advance);
    }
  }
  function queue(){if(!frame&&(svg||!getSelection()?.isCollapsed))frame=requestAnimationFrame(paint);}
  const reposition=()=>{snap=true;queue();};
  document.addEventListener('pointerdown',e=>{drag=e.isPrimary&&e.button===0;justReleased=-Infinity;tip=undefined;},options);
  const finish=()=>{if(drag)justReleased=performance.now();drag=false;};
  document.addEventListener('pointerup',finish,options);document.addEventListener('pointercancel',finish,options);
  window.addEventListener('blur',()=>{drag=false;justReleased=-Infinity;reposition();},options);
  document.addEventListener('selectionchange',queue,options);document.addEventListener('scroll',reposition,options);window.addEventListener('resize',reposition,options);media.addEventListener('change',reposition,options);reduce.addEventListener('change',reposition,options);queue();
  return ()=>{ac.abort();cancelAnimationFrame(frame);clear();};
}
