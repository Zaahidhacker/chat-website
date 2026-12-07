import {chromium,devices} from 'playwright';import {existsSync} from 'node:fs';import assert from 'node:assert/strict';import http from 'node:http';import path from 'node:path';import {readFile,writeFile,mkdir} from 'node:fs/promises';import {createFixture,users} from './transport-fixture.mjs';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');const baseline=url.pathname.startsWith('/baseline/'),root=path.resolve(baseline?'work/native-motion/baseline':'dist');let route=baseline?url.pathname.slice(9):url.pathname;if(route==='/')route='/index.html';const file=path.resolve(root,'.'+route);if(!file.startsWith(root+'/'))throw Error();let body=await readFile(file);if(baseline&&file.endsWith('.html'))body=body.toString().replaceAll('"/assets/','"/baseline/assets/');res.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');res.end(body)}catch{res.writeHead(404).end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});const f=createFixture(220),contexts=[],errors=[],results=[],metrics={};
async function client(i,width=412,extra={}){const c=await browser.newContext({viewport:{width,height:892},isMobile:true,hasTouch:true,serviceWorkers:'block',...extra});contexts.push(c);await f.install(c);await c.addInitScript(()=>{if(window.CloseWatcher){const Native=window.CloseWatcher;window.__closeRequests=[];window.CloseWatcher=class extends Native{constructor(){super();window.__closeRequests.push(this)}}}});const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(origin);await p.locator('#email').fill(users[i].email);await p.locator('#password').fill('test-password-only');await p.getByRole('button',{name:'Enter our universe',exact:true}).click();await p.locator('#message-input').waitFor();await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(250);return p}
async function check(name,fn){await fn();results.push(name);console.log('PASS '+name)}
async function viewport(p,height,offset=0,scale=1){await p.evaluate(({height,offset,scale})=>{const vv=visualViewport;for(const [key,value]of Object.entries({height,offsetTop:offset,scale}))Object.defineProperty(vv,key,{configurable:true,value});vv.dispatchEvent(new Event('resize'));vv.dispatchEvent(new Event('scroll'))},{height,offset,scale});await p.waitForTimeout(75)}
async function bottom(p){await p.locator('#messages').evaluate(el=>el.scrollTop=el.scrollHeight);await p.waitForTimeout(80)}
try{
 await mkdir('work/native-motion',{recursive:true});
 assert.match(await readFile('dist/index.html','utf8'),/interactive-widget=resizes-visual/);
 const a=await client(0),b=await client(1,393);for(const p of [a,b])assert(await p.locator('#messages').evaluate(el=>el.scrollHeight-el.scrollTop-el.clientHeight<3),'Initial conversation must open at the latest message');
 await check('focus follows changing geometry even without resize events',async()=>{await a.locator('#message-input').blur();await a.locator('#message-input').focus();await a.evaluate(()=>Object.defineProperty(visualViewport,'height',{configurable:true,value:520}));await a.waitForTimeout(90);assert.equal(await a.locator('.app-layout').evaluate(el=>el.clientHeight),520);await viewport(a,892);await a.waitForTimeout(650);assert.equal(await a.evaluate(()=>document.documentElement.hasAttribute('data-viewport-moving')),false);await a.evaluate(()=>Object.defineProperty(visualViewport,'height',{configurable:true,value:880}));await a.waitForTimeout(90);assert.equal(await a.locator('.app-layout').evaluate(el=>el.clientHeight),892,'Focus sampling must stop while idle');await viewport(a,892)});
 await check('progressive visual viewport resize tracks the composer once and keeps latest messages pinned',async()=>{await bottom(a);await a.locator('#message-input').focus();for(const height of [850,810,740,650,560,470,410,460,540,680,810,892]){await viewport(a,height);const state=await a.evaluate(()=>{const l=document.querySelector('#messages'),c=document.querySelector('#composer').getBoundingClientRect();return{bottom:c.bottom,gap:l.scrollHeight-l.scrollTop-l.clientHeight,height:document.querySelector('.app-layout').clientHeight}});assert(Math.abs(state.height-height)<2);assert(state.bottom<=height+1);assert(state.gap<3,'Latest stays pinned '+JSON.stringify({height,...state}))}assert.equal(await a.locator('#message-input').evaluate(el=>document.activeElement===el),true)});
 await check('toolbar offsets preserve an older reading anchor and pinch zoom remains browser-owned',async()=>{await a.locator('#messages').evaluate(el=>el.scrollTop=el.scrollHeight*.35);await a.waitForTimeout(100);const anchor=await a.evaluate(()=>{const l=document.querySelector('#messages'),r=l.getBoundingClientRect(),n=[...l.querySelectorAll('[data-message]')].find(n=>n.getBoundingClientRect().bottom>r.top+10);return{id:n.dataset.message,y:n.getBoundingClientRect().top}});for(const [h,y]of [[700,0],[520,14],[780,0],[892,0]]){await viewport(a,h,y);assert(Math.abs(await a.locator(`[data-message="${anchor.id}"]`).evaluate(el=>el.getBoundingClientRect().top)-anchor.y)<3)}const before=await a.evaluate(()=>document.documentElement.style.getPropertyValue('--app-height'));await viewport(a,450,20,1.8);assert.equal(await a.evaluate(()=>document.documentElement.style.getPropertyValue('--app-height')),before);await viewport(a,892)});
 await check('multiline growth and rapid typing preserve selection, delivery and bottom anchoring',async()=>{await bottom(a);await a.locator('#message-input').fill('One line\nSecond line\nThird line\nFourth line');await a.locator('#message-input').evaluate(el=>el.setSelectionRange(12,12));await a.waitForTimeout(250);assert.equal(await a.locator('#message-input').evaluate(el=>el.selectionStart),12);assert((await a.locator('#message-input').boundingBox()).height>70);await viewport(a,410);assert((await a.locator('#composer').boundingBox()).y>=0);for(let i=0;i<5;i++){await a.locator('#message-input').fill('Fluid message '+i);await a.getByRole('button',{name:'Send message',exact:true}).click();await b.getByText('Fluid message '+i,{exact:true}).waitFor()}await a.locator('#message-input').fill('A draft while a message arrives');f.add(users[1].id,'An incoming thought while you type');await a.getByText('An incoming thought while you type',{exact:true}).waitFor();assert.equal(await a.locator('#message-input').inputValue(),'A draft while a message arrives');await viewport(a,892)});
 const pixel=await client(1,undefined,devices['Pixel 7 Pro']);
 await check('Enter and touch run one composer-to-message flight with no duplicate on acknowledgement',async()=>{
  const desktop=await client(0,1280,{isMobile:false,hasTouch:false});
  for(const [page,trigger,body] of [[desktop,'enter','hi'],[pixel,'tap','hi again'],[pixel,'enter','hello'],[pixel,'beforeinput','Mobile keyboard send']]){
   const input=page.locator('#message-input');
   await input.fill(body);
   await input.press('Shift+Enter');
   assert.equal(await input.inputValue(),body+'\n');
   await input.dispatchEvent('keydown',{key:'Enter',isComposing:true});
   assert.equal(await input.inputValue(),body+'\n');
   await page.evaluate(body=>{
    const nativeAnimate=Element.prototype.animate,parts=[];
    Element.prototype.animate=function(...args){
     const animation=nativeAnimate.apply(this,args);
     if(this.localName==='span'&&this.getRootNode().host?.matches('.send-flight'))parts.push(animation);
     return animation;
    };
    window.sendFlight=new Promise(resolve=>{
     const observer=new MutationObserver(()=>{
      const overlay=document.querySelector('.send-flight');
      if(!overlay)return;
      observer.disconnect();
      Element.prototype.animate=nativeAnimate;
      const bubble=[...document.querySelectorAll('#messages .message-text')].findLast(node=>node.textContent===body).closest('.bubble');
      const rise=overlay.getAnimations()[0];
      function sample(ms){
       rise.currentTime=ms;
       for(const part of parts)part.currentTime=ms;
       const spans=parts.map(part=>part.effect.target.getBoundingClientRect());
       return {y:overlay.getBoundingClientRect().y,left:Math.min(...spans.map(r=>r.left)),right:Math.max(...spans.map(r=>r.right))};
      }
      const start=sample(0),middle=sample(100),landedWidth=sample(220);
      sample(0);
      const composer=document.querySelector('#composer').getBoundingClientRect(),end=bubble.getBoundingClientRect();
      resolve({start,middle,landedWidth,end:end.toJSON(),composer:composer.toJSON(),
       inert:overlay.inert,hidden:getComputedStyle(bubble).opacity==='0',duration:rise.effect.getTiming().duration});
     });
     observer.observe(document.body,{childList:true,subtree:true});
    });
   },body);
   if(trigger==='tap')await page.getByRole('button',{name:'Send message',exact:true}).tap();
   else if(trigger==='beforeinput'){
    const accepted=await input.evaluate(el=>el.dispatchEvent(new InputEvent('beforeinput',{inputType:'insertLineBreak',cancelable:true,bubbles:true})));
    assert.equal(accepted,false);
   }
   else await input.press('Enter');
   const flight=await page.evaluate(()=>Promise.race([window.sendFlight,new Promise(r=>setTimeout(()=>r(null),1000))]));
   assert(flight?.inert && flight.hidden);
   assert(Math.abs(flight.start.y-flight.composer.y)<20);
   assert(Math.abs(flight.start.left-flight.composer.left)<1);
   assert(Math.abs(flight.start.right-flight.composer.right)<1);
   assert(flight.end.y<flight.landedWidth.y && flight.landedWidth.y<flight.middle.y && flight.middle.y<flight.start.y);
   assert(flight.start.left<flight.middle.left && flight.middle.left<flight.end.left);
   assert(Math.abs(flight.landedWidth.left-flight.end.left)<1);
   assert(Math.abs(flight.landedWidth.right-flight.end.right)<1);
   assert.equal(flight.duration,330);
   assert.equal(await input.inputValue(),'');
   assert(await input.evaluate(el=>el===document.activeElement));
   await page.locator('.send-flight').waitFor({state:'detached'});
   const sent=page.locator('#messages .message-text').getByText(body,{exact:true});
   assert.equal(await sent.count(),1);
   assert.equal(await sent.evaluate(el=>getComputedStyle(el.closest('.bubble')).opacity),'1');
  }
  await b.emulateMedia({reducedMotion:'reduce'});
  await b.locator('#message-input').fill('Still sends immediately');
  await b.locator('#message-input').press('Enter');
  await b.getByText('Still sends immediately',{exact:true}).waitFor();
  assert.equal(await b.locator('.send-flight').count(),0);
  await b.emulateMedia({reducedMotion:'no-preference'});
 });
 await check('the same send flight continues as the mobile keyboard and toolbar move',async()=>{
  const a=pixel;
  await bottom(a);
  await a.evaluate(()=>{localStorage.setItem('universe-motion','full');document.documentElement.removeAttribute('data-motion')});
  // Closed keyboard: send and record the settled bubble rect.
  await a.locator('#message-input').fill('Closed keyboard landing');
  await a.getByRole('button',{name:'Send message',exact:true}).click();
  await a.getByText('Closed keyboard landing',{exact:true}).waitFor();
  await a.locator('.send-flight').waitFor({state:'detached'});
  const closed=await a.locator('.bubble').filter({hasText:'Closed keyboard landing'}).boundingBox();
  // Keyboard open: shrink the viewport, send, dismiss during the send.
  await viewport(a,520);
  await a.locator('#message-input').focus();
  await a.locator('#message-input').fill('Open keyboard landing');
  await a.getByRole('button',{name:'Send message',exact:true}).click();
  const flight=a.locator('.send-flight');
  await flight.evaluate(el=>{
   window.keyboardFlight=el.getAnimations()[0];
   window.keyboardFlight.pause();
   window.keyboardFlight.currentTime=160;
  });
  await viewport(a,580,16);
  await viewport(a,a.viewportSize().height);
  const openBubble=a.locator('.bubble').filter({hasText:'Open keyboard landing'});
  assert.equal(await openBubble.evaluate(el=>getComputedStyle(el).opacity),'0');
  await flight.evaluate(el=>{
   if(el.getAnimations()[0]!==window.keyboardFlight)throw Error('Keyboard changes restarted the flight');
   window.keyboardFlight.currentTime=329;
  });
  const [visual,landing]=await Promise.all([flight.boundingBox(),openBubble.boundingBox()]);
  assert(Math.abs(visual.y+visual.height-landing.y-landing.height)<1);
  assert(Math.abs(visual.x+visual.width-landing.x-landing.width)<1);
  await flight.evaluate(()=>window.keyboardFlight.play());
  await flight.waitFor({state:'detached'});
  assert.equal(await openBubble.evaluate(el=>getComputedStyle(el).opacity),'1');
  const open=await openBubble.boundingBox();
  assert(Math.abs(open.y-closed.y)<8,'Keyboard-open send must land at the same height as the closed send');
  assert(Math.abs((open.x+open.width)-(closed.x+closed.width))<8,'Own bubbles stay right-aligned in both cases');
 });
 await check('long press opens existing actions; scrolling and cancellation never open them',async()=>{await bottom(b);const article=b.locator('[data-message]').last(),box=await article.locator('.bubble').boundingBox();await b.dispatchEvent(`[data-message="${await article.getAttribute('data-message')}"] .bubble`,'pointerdown',{pointerId:77,pointerType:'touch',isPrimary:true,clientX:box.x+30,clientY:box.y+20});await b.getByRole('dialog',{name:'A little moment.',exact:true}).waitFor();await b.getByRole('button',{name:'Close',exact:true}).click();await b.waitForTimeout(180);await article.locator('.bubble').dispatchEvent('pointerdown',{pointerId:78,pointerType:'touch',isPrimary:true,clientX:box.x+30,clientY:box.y+20});await article.locator('.bubble').dispatchEvent('pointercancel',{pointerId:78,pointerType:'touch',isPrimary:true});await b.waitForTimeout(520);assert.equal(await b.getByRole('dialog').count(),0)});
 await check('dialog exits are noninteractive, interruptible and leave no ghosts or stale focus',async()=>{for(let i=0;i<4;i++){await b.getByRole('button',{name:'Conversation options',exact:true}).click();await b.getByRole('button',{name:'Close',exact:true}).click()}await b.waitForTimeout(200);assert.equal(await b.locator('.motion-ghost').count(),0);assert.equal(await b.locator('#app').evaluate(el=>el.inert),false);assert.equal(await b.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Conversation options')});
 await check('native close requests dismiss dialogs and navigation without changing browser history',async()=>{const available=await b.evaluate(()=>!!window.CloseWatcher);if(!available)return;const history=await b.evaluate(()=>window.history.length);await b.getByRole('button',{name:'Conversation options',exact:true}).click();await b.getByRole('dialog').waitFor();await b.evaluate(()=>window.__closeRequests.at(-1).requestClose());await b.getByRole('dialog').waitFor({state:'hidden'});await b.getByRole('button',{name:'Open navigation',exact:true}).click();await b.getByRole('dialog',{name:'Our spaces',exact:true}).waitFor();await b.evaluate(()=>window.__closeRequests.at(-1).requestClose());await b.getByRole('dialog',{name:'Our spaces',exact:true}).waitFor({state:'hidden'});assert.equal(await b.evaluate(()=>window.history.length),history)});
 await check('reduced motion cancels in-flight animations while retaining every interaction',async()=>{await b.getByRole('button',{name:'Conversation options',exact:true}).click();await b.emulateMedia({reducedMotion:'reduce'});assert.equal(await b.locator('#modal-root .modal').evaluate(el=>el.getAnimations().length),0);await b.getByRole('button',{name:'Close',exact:true}).click();assert.equal(await b.locator('.motion-ghost').count(),0);await viewport(b,500,14);assert.equal(Math.round((await b.locator('.app-layout').boundingBox()).y),14,'Reduced motion must retain viewport positioning');const composer=await b.locator('#composer').boundingBox();assert(composer.y+composer.height<=515,'Reduced motion keeps the composer inside the visible viewport');await viewport(b,892);await b.emulateMedia({reducedMotion:'no-preference'})});
 await check('settled mobile shell matches the baseline and bubbles stay compact',async()=>{
  const props=['fontFamily','fontWeight','fontSize','letterSpacing','lineHeight','color','backgroundColor','borderRadius','paddingTop','paddingRight','paddingBottom','paddingLeft','marginTop','marginBottom','textAlign'];const selectors=['.chat-header','#partner-name','.message.own .bubble','.message:not(.own) .bubble','.composer','.composer textarea','.composer .send','.mobile-spaces'];
  async function capture(base){const c=await browser.newContext({viewport:{width:412,height:892},serviceWorkers:'block'});contexts.push(c);await f.install(c);if(base)await c.route('**/assets/**',route=>{const u=new URL(route.request().url());return route.continue(u.pathname.startsWith('/baseline/')?{}:{url:origin+'/baseline'+u.pathname})});const p=await c.newPage();await p.goto(origin+(base?'/baseline/':'/'));await p.getByRole('button',{name:'Take a peek',exact:false}).click();await p.locator('#message-input').waitFor();await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(450);return p.evaluate(({selectors,props})=>selectors.map(s=>{const e=document.querySelector(s),c=getComputedStyle(e),r=e.getBoundingClientRect();return{selector:s,styles:Object.fromEntries(props.map(k=>[k,c[k]])),width:Math.round(r.width*100)/100,height:Math.round(r.height*100)/100}}),{selectors,props})}
  const baseline=JSON.parse(await readFile('tests/fixtures/motion-resting-styles.json','utf8')).styles,updated=await capture(false);await writeFile('work/native-motion/design-comparison.json',JSON.stringify({baseline,updated},null,2));for(let i=0;i<baseline.length;i++){
   if(updated[i].selector.endsWith('.bubble')){
    assert(Number(updated[i].styles.fontWeight)>=600);
    assert(parseFloat(updated[i].styles.paddingTop)<parseFloat(baseline[i].styles.paddingTop));
    const {fontWeight,fontSize,lineHeight,paddingTop,paddingBottom,paddingLeft,paddingRight,...rest}=updated[i].styles;
    for(const key of Object.keys(rest))assert.equal(rest[key],baseline[i].styles[key]);
   }else{
    assert.deepEqual(updated[i].styles,baseline[i].styles);
    assert(Math.abs(updated[i].width-baseline[i].width)<=.5);
    assert(Math.abs(updated[i].height-baseline[i].height)<=.5);
   }
  }
 });
 await check('frame and long-animation-frame diagnostics collect actual browser timings',async()=>{await a.emulateMedia({reducedMotion:'no-preference'});await bottom(a);metrics.frames=await a.evaluate(async()=>{const frames=[],loafs=[];let o;try{o=new PerformanceObserver(list=>loafs.push(...list.getEntries().map(e=>({duration:e.duration,blockingDuration:e.blockingDuration}))));o.observe({type:'long-animation-frame',buffered:false})}catch{}let prior=performance.now();for(let i=0;i<90;i++){await new Promise(requestAnimationFrame);const now=performance.now();frames.push(now-prior);prior=now;if(i%15===0){const t=document.querySelector('#message-input');t.value+=' a little thought';t.dispatchEvent(new Event('input',{bubbles:true}))}}o?.disconnect();return{longAnimationFrameSupported:PerformanceObserver.supportedEntryTypes.includes('long-animation-frame'),samples:frames.length,p50:frames.sort((a,b)=>a-b)[45],p95:frames[85],max:Math.max(...frames),longAnimationFrames:loafs}});console.log('FRAME DIAGNOSTICS '+JSON.stringify(metrics.frames));assert(metrics.frames.longAnimationFrames.every(e=>e.duration<500),'No catastrophic rendering stall')});
 assert.deepEqual(errors,[]);await writeFile('work/native-motion/report.json',JSON.stringify({passed:true,kind:'Chromium emulation and synthetic VisualViewport events, not physical Android IME/120Hz validation',results,metrics,errors},null,2));
}finally{await browser.close();server.close()}
