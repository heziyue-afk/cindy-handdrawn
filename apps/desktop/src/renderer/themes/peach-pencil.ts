import {watchPeachSelection} from './peach-selection';
import {mountPeachPen} from './peach-pen';
import {frameTracks} from './peach-frame';
const peach = new Set(['d92864b9fa92b515766d7a49ef9844d2-local','4b7d8f5592caeec44acbf155adabade0-local']);
const control=':is(button,a[href],summary,select,[role=button],[role=tab],[role=option],[role^=menuitem],[role=treeitem],[role=link],[role=radio],[role=checkbox],[role=switch],[role=combobox],[data-menu-row],[data-sidebar-session-row],.cursor-pointer,[data-selected],[aria-selected],[aria-current],[aria-pressed],[class*="hover:bg-"]):not(.work-step[aria-current=step])';
const enabled=':not(:disabled,[aria-disabled=true],[data-disabled]:not([data-disabled=false]),input[type=hidden],[contenteditable=true],[role=textbox],textarea,[role=switch],.cindy-switch)';
const chosen=':is([aria-current]:not([aria-current=false]),[aria-selected=true],[aria-checked=true],[aria-pressed=true],[data-selected=true],[data-state=active],[data-state=checked],[data-state=on],[data-active=true],[class~="bg-sidebar-item-active"],[class~="bg-[var(--settings-menu-bg-selected)]"])';
const hover=':is(:hover,:focus-visible,[data-highlighted],[data-menu-active])';
const ctl=control+enabled;
const preview=ctl+':not('+chosen+')'+hover;
// :hover matches the full ancestor chain. Only the innermost hovered control owns ink.
// Include switches and disabled controls here so their parents do not draw on their behalf.
const inkOwner=ctl+':not('+chosen+'):is([data-peach-hover]:hover,:focus-visible,[data-highlighted]:not(:hover),[data-menu-active]:not(:hover))';
const picked=ctl+chosen;
const row='[data-session-id][role=button]';
const rowLabel='.sidebar-title-marquee';
const rowInk=row+inkOwner+' '+rowLabel+'::after';
const under=inkOwner+':not('+row+')::after,'+rowInk;
function pencilLine(color:string) {
  // Anchor the pattern seam and the tapered flick to the same right-hand point.
  // The ribbon's two contours vary the pen pressure without filters or extra layers.
  const ribbon='M0 3.7C3 .4 4.9 -.4 8 2.4S14.2 8.7 18.6 4.1S24 .6 27.3 3.2S32.1 6.5 35.4 3.7S42.3 -.4 46 3.3S52.3 7.6 56.1 5.1S61.5 5.8 64 3.7V4.8C61 7.2 59.5 4.4 56.7 6.1S49.4 8.3 45.2 4.4S39.7 1.8 36 4.6S30.2 7.5 26.5 4.3S22.6 1.6 19.3 5.2S12.8 9.1 7.4 3.4S2.8 2.1 0 4.8Z';
  const art='<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" fill="'+color+'"><defs><pattern id="w" x="100%" width="64" height="8" patternUnits="userSpaceOnUse" viewBox="0 0 64 8"><path d="'+ribbon+'"/></pattern></defs><rect width="100%" height="8" transform="translate(-12)" fill="url(#w)"/><svg x="100%" width="1" height="8" overflow="visible"><path d="M-12 3.7C-8.2 -.3 -6.8 5.1 -4 3.1Q-1.9 1.8 0 .5Q-2 3.6 -4.3 4.6C-7.4 6.2 -8.4 1.3 -12 4.8Z"/></svg></svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(art)+'")';
}
// Nine-slice art keeps corners at their drawn size, without inserting nodes or moving content.
function stroke(color:string,alpha:number){
  const art='<svg xmlns="http://www.w3.org/2000/svg" width="48" height="34" viewBox="0 0 48 34" fill="none" stroke="'+color+'" opacity="'+alpha+'" stroke-linecap="round"><path stroke-width="1.15" d="M9 2.4 Q16 1.1 24 2 T39 1.8 Q45.6 1.5 46 8 Q45.5 14 46.1 23 T39.5 31.8 Q31 31 23 32 T8 31.7 Q1.4 32.4 2.1 24 Q2.6 16 1.9 9 Q2 2.3 9.6 2.5"/><path opacity=".38" stroke-width=".7" d="M3.3 13 Q2.1 3.5 10.7 3.5 M37 30.7 Q43.9 32.1 44.8 25.6"/></svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(art)+'")';
}
// Fixed-size corners and fixed edge thickness, reused at every multiline height.
function composerStroke(color:string){
  const art='<svg xmlns="http://www.w3.org/2000/svg" width="900" height="86" fill="none" stroke="'+color+'" stroke-linejoin="round" stroke-linecap="round"><path stroke-width="1.25" d="M16 3 C99 1.1 174 4.4 251 2.9 S443 4.4 538 2.6 S762 4.6 883.5 2.8 Q896.8 1.8 897 13.2 C898 31.5 895.5 54 897 71.8 Q898.2 83.7 884 82.8 C801 84.2 695 80.7 594 83 S383 81.1 272 83 S107 81.1 16 83 Q2.2 83.8 3.4 71.7 C4.4 55 1.4 34.2 3.2 15 Q3.7 2.2 18.6 3.6"/><path opacity=".45" stroke-width=".85" d="M3.8 28 Q1.5 5.6 14 5 Q35 3 67 4.4 M836 84 Q867 84.6 885 84 Q897 83.8 895.6 73.6"/></svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(art)+'")';
}
const dialogue=':is([data-composer-ink-shell],[role=dialog],[role=alertdialog],[role=listbox],[data-radix-popper-content-wrapper],.peach-chat-paper)';
const styles=`@media (forced-colors:none) {
  :root {--peach-composer-stroke:${composerStroke('#AD726E')};--peach-chat-edge:${stroke('#A77672',.72)};}
  :root.dark {--peach-composer-stroke:${composerStroke('#D1A09D')};--peach-chat-edge:${stroke('#D6A6A1',.72)};}
  /* Paint the existing border box. No overlay, hit target or per-message animation. */
  .peach-chat-paper {border-color:transparent!important;border-image:var(--peach-chat-edge) 9 / 9px / 0 stretch;background-clip:padding-box;}
  .peach-chat-paper.rounded-full {border-image-width:12px;}
  .peach-chat-paper${chosen} {border-image-source:none;}
  :root {--peach-line:${pencilLine('#AD726E')};--peach-picked:${stroke('#AD726E',1)};}
  :root.dark {--peach-line:${pencilLine('#D1A09D')};--peach-picked:${stroke('#D1A09D',1)};}
  :root ::selection,:root::selection {background-color:transparent!important;text-decoration:underline wavy var(--focus-ring);}
  :root[data-peach-selection] ::selection,:root[data-peach-selection]::selection {text-decoration-line:none;}
  [data-composer-paper],[data-composer-paper]:focus-within {border-color:transparent!important;}
  [data-composer-ink-shell]>[data-composer-pencil]{display:block!important;position:absolute;inset:0;pointer-events:none;contain:paint;border:0 solid transparent;border-image:var(--peach-composer-stroke) 16 20 / 16px 20px / 0 stretch;opacity:.66;}
  [data-composer-ink-shell]:focus-within>[data-composer-pencil]{opacity:.95;}
  [data-menu-highlight-layer],.cindy-segmented-plate{opacity:0!important;}
  /* Keep tab geometry and keyboard focus. The pencil layer owns the selection outline. */
  [data-settings-navigation] > [role=tab][aria-selected=true] {border-color:transparent!important;}
  :is([role=switch],.cindy-switch) {
    /* One translucent brush pass and one tapered skip, fixed to the track as the thumb moves. */
    --peach-track-wash:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 20' preserveAspectRatio='none'%3E%3Cpath fill='%23815054' opacity='.16' d='M-2 14Q5 12.4 12 13.3T25 13Q31 12 38 9.5V22H-2Z'/%3E%3Cpath fill='%23fff7ee' opacity='.54' d='M3.8 8.2Q7.5 5.5 15.2 5.8Q9.1 6.2 5.1 8.3Q4 8.9 3.8 8.2Z'/%3E%3C/svg%3E");
    background-image:var(--peach-track-wash);background-repeat:no-repeat;background-size:100% 100%;background-origin:border-box;background-clip:border-box;
  }
  :is([role=switch],.cindy-switch):is([aria-checked=true],[data-state=checked]) {background-color:#FDC7C3;}
  :is([role=switch],.cindy-switch):is([aria-checked=false],[data-state=unchecked]) {background-color:#A39A97;background-image:none;}
  :root.dark :is([role=switch],.cindy-switch):is([aria-checked=false],[data-state=unchecked]) {background-color:#716967;}
  :where(${ctl}),:where(${row} ${rowLabel}) {position:relative;}
  ${under},${picked}::after {content:"";display:block;position:absolute;pointer-events:none;z-index:1;box-sizing:border-box;}
  ${preview},${preview} :is(.underline,[class~="group-hover:underline"],[class~="hover:underline"]) {text-decoration-line:none!important;}
  :is([class~="hover:underline"]:hover,.group:hover [class~="group-hover:underline"]) {text-decoration-style:wavy!important;}
  ${under} {inset:auto 3px 1px;height:8px;border:0;border-radius:0;background:var(--peach-line) left bottom / 100% 100% no-repeat;}
  ${row} ${rowLabel} {padding-bottom:9px;}
  ${rowInk} {left:0;right:0;bottom:0;height:8px;transform:scaleY(.625);transform-origin:bottom;}
  :root {--peach-pen-color:#AD726E;} :root.dark {--peach-pen-color:#D1A09D;}
  [data-peach-pen] {display:none;}
  ${inkOwner}:not(${row})>[data-peach-pen],${row}${inkOwner} ${rowLabel}>[data-peach-pen] {display:block;}
  ${inkOwner}[data-peach-pen-host]:not(${row})::after,${row}${inkOwner} ${rowLabel}[data-peach-pen-host]::after {display:none;animation:none;}
  @keyframes peach-nib-write {from{stroke-dashoffset:1.005;}to{stroke-dashoffset:0;}}
  ${picked}::after {inset:0;height:auto;background:transparent;border:0;border-image:var(--peach-selected-frame,var(--peach-picked) 9 / 8px / 0 stretch)!important;}
  @keyframes peach-write-line {
    0% {clip-path:inset(0 100% 0 0 round 3px);opacity:.28;animation-timing-function:cubic-bezier(.42,0,.72,1);}
    20% {clip-path:inset(0 90% 0 0 round 3px);opacity:.92;animation-timing-function:cubic-bezier(.25,.45,.24,1);}
    76% {clip-path:inset(0 8% 0 0 round 3px);opacity:1;animation-timing-function:cubic-bezier(.34,.05,.25,1);}
    100% {clip-path:inset(0 0 0 0 round 0);opacity:1;}
  }
  ${frameTracks}
  :is([data-sidebar-session-row],[data-sidebar-navigation-row],[role^=menuitem],[role=option],[role=tab],[role=treeitem],[data-menu-row],.cindy-segmented-option,[class~="bg-sidebar-item-active"],[class~="bg-[var(--settings-menu-bg-selected)]"]) {
    background-color:transparent!important;background-image:none!important;box-shadow:none!important;
  }
  ${ctl}:is(${hover},${chosen}):not(.cindy-button,.composer-send,[role=switch],input,select) {background-color:var(--peach-rest-bg,transparent)!important;}
  .composer-send:enabled:is(:hover,:active) .composer-send-face {background:var(--send-btn-bg)!important;}
  .cindy-button:enabled:is(:hover,:focus-visible,:active,[aria-pressed=true]) {--button-face-bg:var(--peach-rest-face,var(--surface-chip))!important;}
  [data-peach-variant=cta] {--peach-rest-face:var(--accent-cta-bg-pure);}
  [data-peach-variant=secondary] {--peach-rest-face:var(--surface-elevated);}
  [data-peach-palette=confirmation] {--peach-rest-face:var(--confirm-btn-primary-bg);}
  [data-peach-palette=confirmation][data-peach-variant=secondary] {--peach-rest-face:transparent;}
  [data-peach-palette=permission] {--peach-rest-face:var(--perm-allow-btn-bg);}
  [data-peach-tone=quiet],[data-peach-tone=danger] {--peach-rest-face:transparent;}
  [data-peach-tone=danger-solid] {--peach-rest-face:hsl(var(--destructive));}
  [data-peach-tone=danger-surface] {--peach-rest-face:color-mix(in srgb,hsl(var(--destructive)) 15%,var(--surface-elevated));}
  @media(prefers-reduced-motion:no-preference){
    [data-peach-pen] mask path {animation:peach-nib-write var(--peach-pen-time) linear(0,.013 7%,.08 17%,.255 30%,.515 46%,.625 56%,.684 63%,.849 76%,.961 89%,1) both;}
    ${under} {animation:peach-write-line 160ms linear backwards;}
    :is([role=checkbox],[role=radio],[data-icon-only=true]) {--peach-frame-name:peach-draw-small;--peach-frame-ms:155ms;}
    ${picked}::after {animation:var(--peach-frame-name,peach-draw-frame) var(--peach-frame-ms,205ms) linear backwards;}
    /* Reuse the painted frame. A single directional reveal replaces the polygon sweep inside dialogs. */
    @keyframes peach-dialog-ink {from{clip-path:inset(0 100% 0 0);}to{clip-path:inset(0);}}
    ${dialogue} ${picked}::after {animation:peach-dialog-ink 155ms cubic-bezier(.3,.04,.2,1) backwards;}
    [data-composer-ink-shell]>[data-composer-pencil]{transition:opacity 115ms cubic-bezier(.2,.65,.32,1);}
  }
}`;
let detachHover:(()=>void)|undefined;
function observeHover(){
  let owner:Element|null=null,timer:number|undefined,unmount:(()=>void)|undefined;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  function reset(){window.clearTimeout(timer);unmount?.();unmount=undefined;owner?.removeAttribute('data-peach-hover');owner=null;}
  function enter(e:PointerEvent){
    if(e.pointerType==='touch')return;
    const el=e.target instanceof Element?e.target.closest(control):null;
    if(el===owner)return;
    reset();
    if(!el||!el.matches(enabled))return;
    owner=el;
    const mark=()=>{if(!el.isConnected||el!==owner||!el.matches(':hover'))return;
      el.setAttribute('data-peach-hover','');
      if(!el.matches(chosen)&&!window.matchMedia('(forced-colors: active)').matches){
        const isRow=el.matches(row),host=isRow?el.querySelector(rowLabel):el;
        if(host)unmount=mountPeachPen(host,isRow);
      }
    };
    if(motion.matches)mark();else timer=window.setTimeout(mark,50);
  }
  function leave(e:PointerEvent){if(!e.relatedTarget)reset();}
  const ac=new AbortController(),opts={capture:true,passive:true,signal:ac.signal};
  document.addEventListener('pointerover',enter,opts);document.addEventListener('pointerout',leave,opts);
  window.addEventListener('blur',reset,opts);
  return ()=>{reset();ac.abort();};
}
if(import.meta.hot)import.meta.hot.dispose(()=>detachHover?.());
export function syncPeachPencil(id:string) {
  const key='cindy-peach-interactions';
  const current=document.getElementById(key);
  if (!peach.has(id)) {current?.remove();detachHover?.();detachHover=undefined;return;}
  if(!detachHover){const h=observeHover(),s=watchPeachSelection();detachHover=()=>{h();s();};}
  if (current) {if(current.textContent!==styles) current.textContent=styles;return;}
  const sheet=document.createElement('style');
  sheet.id=key;sheet.textContent=styles;document.head.appendChild(sheet);
}
