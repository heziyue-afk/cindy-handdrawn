// Reveal the original painted ribbon. The nib controls timing only, never the artwork.
const ns='http://www.w3.org/2000/svg';
export function mountPeachPen(host:Element, title:boolean){
  if(!(host instanceof HTMLElement)||host.matches('input,select,textarea,summary:empty'))return undefined;
  const inset=title?0:3,w=Math.round((host.clientWidth||host.getBoundingClientRect().width)-2*inset);
  if(w<7)return undefined;
  const svg=document.createElementNS(ns,'svg'),defs=document.createElementNS(ns,'defs');
  const mask=document.createElementNS(ns,'mask'),nib=document.createElementNS(ns,'path'),ink=document.createElementNS(ns,'foreignObject');
  const id='peach-nib-'+(++serial);
  svg.dataset.peachPen='';svg.setAttribute('aria-hidden','true');
  svg.setAttribute('viewBox','0 0 '+w+' 8');svg.setAttribute('preserveAspectRatio','none');
  svg.style.cssText='position:absolute;pointer-events:none;z-index:1;left:'+inset+'px;bottom:'+(title?0:1)+'px;width:calc(100% - '+(inset*2)+'px);height:'+(title?5:8)+'px;--peach-pen-time:'+Math.round(Math.min(175,98+Math.sqrt(w)*5))+'ms';
  mask.id=id;mask.setAttribute('maskUnits','userSpaceOnUse');mask.setAttribute('x','-1');mask.setAttribute('y','-1');mask.setAttribute('width',String(w+2));mask.setAttribute('height','10');
  nib.setAttribute('d','M-6 4H'+(w+6));nib.setAttribute('pathLength','1');nib.setAttribute('stroke','white');nib.setAttribute('fill','none');nib.setAttribute('stroke-width','10');nib.setAttribute('stroke-linecap','round');nib.setAttribute('stroke-dasharray','1 1');
  const paper=document.createElement('div');paper.style.cssText='width:100%;height:100%;background:var(--peach-line) left bottom / 100% 100% no-repeat';
  ink.setAttribute('width','100%');ink.setAttribute('height','100%');ink.setAttribute('mask','url(#'+id+')');ink.append(paper);
  mask.append(nib);defs.append(mask);svg.append(defs,ink);host.setAttribute('data-peach-pen-host','');host.append(svg);
  return ()=>{svg.remove();host.removeAttribute('data-peach-pen-host');};
}
let serial=0;
