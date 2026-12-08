export const timing=Object.freeze({press:110,micro:140,panel:220,navigation:260,romantic:380});
export const ease='cubic-bezier(.22,1,.36,1)';
import {springSamples,springs} from './motion-physics.js';
const reduced=matchMedia('(prefers-reduced-motion: reduce)'),active=new Map();
export const reducedMotion=()=>reduced.matches||document.hidden;
export const liteMotion=()=>document.documentElement.dataset.motion==='lite';
// Weak hardware can ask for calm motion itself: a long animation frame means
// the device is struggling, so background sparkle and blur switch off for the
// rest of the visit. A manual "full motion" choice is always respected.
(function watchJank(){if(liteMotion()||reduced.matches)return;try{if(localStorage.getItem('universe-motion')==='full')return}catch{} try{const o=new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.blockingDuration>150){document.documentElement.dataset.motion='lite';o.disconnect();break}});o.observe({type:'long-animation-frame',buffered:true});setTimeout(()=>o.disconnect(),15000)}catch{}})();
export function stopMotion(el,commit=false){const a=active.get(el);if(!a)return;if(commit)try{a.commitStyles()}catch{}a.cancel();active.delete(el)}
export function move(el,frames,options={}){
 if(!el?.isConnected)return Promise.resolve();stopMotion(el);
 if(reducedMotion()||!el.animate)return Promise.resolve();
 let a;
 try{a=el.animate(frames,{duration:timing.micro,easing:ease,...options})}catch{return Promise.resolve()}
 active.set(el,a);
 return a.finished.catch(()=>{}).finally(()=>{if(active.get(el)===a){active.delete(el);a.cancel()}});
}
export function release(el,from,velocity=0){
 stopMotion(el);el.style.removeProperty('transform');if(reducedMotion())return;
 const path=springSamples(from,velocity);return move(el,path.map(x=>({transform:`translateX(${x}px)`})),{duration:(path.length-1)/120*1000,easing:'linear'});
}
// Messages that arrive without a composer origin enter in place.
export function enterMessage(el,delay=0){
 if(!el?.isConnected)return Promise.resolve();
 const gentle=liteMotion();
 const frames=gentle
  ?[{transform:'translateY(4px)'},{offset:.58,transform:'translateY(-1px)'},{transform:'none'}]
  :[{transform:'translateY(8px) scale(.96)',offset:0,easing:'cubic-bezier(.22,1,.36,1)'},
    {transform:'translateY(-3px) scale(1.025)',offset:.55,easing:'cubic-bezier(.3,1.25,.4,1)'},
    {transform:'translateY(1px) scale(1.004)',offset:.8,easing:'cubic-bezier(.22,1,.36,1)'},
    {transform:'none',offset:1}];
 return move(el,frames,{duration:gentle?160:250,delay});
}
export function sendPulse(el){return move(el,[{transform:'scale(.8) rotate(-10deg)'},{transform:'none'}],{duration:140})}
export function enterPanel(el){clearExitLayers();return move(el,[{opacity:.6,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:timing.panel})}
export function exitPanel(el,from={opacity:1,transform:'none'}){
 const transform=liteMotion()?'none':'scale(.96) translateY(6px)';
 return move(el,[from,{opacity:0,transform}],{duration:130,fill:'forwards'});
}
export function enterDialog(panel) {
 clearExitLayers();
 move(panel.parentElement,[{opacity:0},{opacity:1}],{duration:timing.micro});
 move(panel,[{transform:liteMotion()?'none':'scale(.96) translateY(6px)'},{transform:'none'}],{duration:timing.panel});
 if(liteMotion())return;
 const group=panel.querySelector('.reaction-picker')||panel.querySelector('.action-list');
 group?.querySelectorAll(':scope > button').forEach((button,index)=>{
  if(index>5)return;
  move(button,[{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],
   {duration:timing.micro,delay:Math.min(index*22,100),fill:'backwards'});
 });
}

export function enterReply(bar) {
 if(!bar)return;
 move(bar,[{opacity:.55,transform:liteMotion()?'none':'translateY(5px) scale(.985)'},{opacity:1,transform:'none'}],
  {duration:timing.micro});
}

export function enterSpace(main,previousTab) {
 if(reducedMotion())return;
 move(main.querySelector('.partner-identity'),[{opacity:.6},{opacity:1}],{duration:timing.micro});
 move(main.querySelector('.content-page'),[{opacity:.65,transform:liteMotion()?'none':'translateY(6px)'},{opacity:1,transform:'none'}],
  {duration:timing.panel});
 const tab=main.querySelector('.space-indicator');
 if(!tab||!previousTab?.width||liteMotion())return;
 const x=previousTab.x-tab.getBoundingClientRect().x;
 if(x)move(tab,[{transform:`translateX(${x}px)`},{transform:'none'}],{duration:timing.navigation});
}

export function animateMessageDetails(current,previous) {
 if(reducedMotion()||liteMotion())return;
 const oldReactions=[...previous.querySelectorAll('.reaction')].map(button=>button.textContent);
 for(const button of current.querySelectorAll('.reaction')){
  const existing=oldReactions.indexOf(button.textContent);
  if(existing>=0){oldReactions.splice(existing,1);continue}
  move(button,[{transform:'translateY(3px) scale(.9)',opacity:.55},{offset:.7,transform:'scale(1.07)',opacity:1},{transform:'none',opacity:1}],{duration:timing.panel});
 }
 const bookmark=current.querySelector('.message-meta > .icon');
 if(bookmark&&!previous.querySelector('.message-meta > .icon')){
  move(bookmark,[{transform:'translateY(2px) scale(.86)',opacity:.5},{transform:'none',opacity:1}],{duration:timing.micro});
 }
}

export function photoTransform(from,to) {
 return `translate(${from.x-to.x}px,${from.y-to.y}px) scale(${from.width/to.width},${from.height/to.height})`;
}
function clear(){for(const [el]of active)stopMotion(el)}
reduced.addEventListener('change',()=>{if(reduced.matches)clear()});document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()});
const ghosts=new Set();
export function exitOverlay(overlay,photoOrigin){
 if(!overlay||reducedMotion())return;
 const livePanel=overlay.querySelector('.modal');
 const currentOpacity=getComputedStyle(overlay).opacity;
 const currentTransform=livePanel?getComputedStyle(livePanel).transform:'none';
 const ghost=overlay.cloneNode(true);ghost.setAttribute('aria-hidden','true');ghost.inert=true;ghost.classList.add('motion-ghost');
 for(const el of ghost.querySelectorAll('[id],[data-action]')){el.removeAttribute('id');el.removeAttribute('data-action')}
 for(const media of ghost.querySelectorAll('audio,video')){media.removeAttribute('src');media.pause()}
 document.body.append(ghost);ghosts.add(ghost);
 const panel=ghost.matches('.photo-lightbox')?ghost:ghost.querySelector('.modal');
 const photo=photoOrigin?.getBoundingClientRect(),art=ghost.querySelector('.photo-canvas img');
 if(photo?.width&&art&&!liteMotion()){
  const visible=overlay.querySelector('.photo-canvas img').getBoundingClientRect();
  const end=art.getBoundingClientRect();
  if(visible.width&&end.width){
   art.closest('.photo-stage').style.overflow='visible';
   art.style.transformOrigin='top left';
   move(ghost,[{opacity:1},{offset:.55,opacity:1},{opacity:0}],{duration:timing.navigation});
   move(art,[{transform:photoTransform(visible,end)},{transform:photoTransform(photo,end)}],
    {duration:timing.navigation}).finally(()=>{ghost.remove();ghosts.delete(ghost)});
   return;
  }
 }
 if(livePanel)move(ghost,[{opacity:currentOpacity},{opacity:0}],{duration:130});
 exitPanel(panel,{opacity:livePanel?1:currentOpacity,transform:currentTransform})
  .finally(()=>{ghost.remove();ghosts.delete(ghost)});
}
export function clearExitLayers(){for(const ghost of ghosts){stopMotion(ghost);for(const node of ghost.querySelectorAll('.modal,.photo-canvas img'))stopMotion(node);ghost.remove()}ghosts.clear()}
export function clearMotion(){clear();clearExitLayers()}
reduced.addEventListener('change',()=>{if(reduced.matches)clearMotion()});document.addEventListener('visibilitychange',()=>{if(document.hidden)clearMotion()});
