// Opens real pages with "Invert light pages" on, then turns OLED Night off on
// the same page and compares the pixels. It reports text, icons and buttons that
// got hard to see, and pictures that lost their real colors, and it saves both
// screenshots of every screen for a review by eye. It also reports errors in the
// extension's own scripts, marks that should have been temporary, and photos
// that showed as negatives while the page loaded. --inner also opens one page
// that each start page links to with a picture, such as a product or an article.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {launchChrome,wait} from '../lab/browser.mjs';
import {iconFindings,lostShapeFindings,paintedTextFindings,pictureFindings,pixelChange,readPng,surfaceTextFindings,tintedButtonFindings} from './checks.mjs';

const root=resolve(import.meta.dirname,'../..'),args=process.argv.slice(2);
const values=name=>args.flatMap((a,i)=>a===name&&args[i+1]?[args[i+1]]:[]),value=(name,fallback)=>values(name)[0]??fallback;
const out=resolve(value('--out',join(root,'dist/audit/invert'))),packageDir=resolve(value('--package',join(root,'dist/chrome')));
const [part,parts]=value('--shard','1/1').split('/').map(Number),screens=+value('--screens','2'),width=1280,height=900;
const list=values('--url').length?values('--url'):JSON.parse(readFileSync(resolve(value('--pages',join(import.meta.dirname,'invert-pages.json'))),'utf8'));
const urls=list.filter((_,i)=>i%parts===part-1);
mkdirSync(join(out,'shots'),{recursive:true});
const nameOf=url=>{const u=new URL(url);return(u.hostname.replace(/^www\./,'')+u.pathname).replace(/[^a-z0-9.]+/gi,'_').replace(/_$/,'').slice(0,60)};
const collector=readFileSync(join(import.meta.dirname,'collect.js'),'utf8'),pages=[];
const limit=(promise,ms,what)=>Promise.race([promise,wait(ms).then(()=>{throw Error(`${what} took too long`)})]);

const errors=[];
const browser=await launchChrome({onEvent:event=>{
  if(event.method!=='Runtime.exceptionThrown')return;
  const detail=event.params.exceptionDetails,text=detail.exception?.description||detail.text||'';
  if(/chrome-extension:/.test(`${detail.url} ${text} ${JSON.stringify(detail.stackTrace||'')}`))errors.push({session:event.sessionId,text:text.split('\n').slice(0,2).join(' ').replace(/chrome-extension:\/\/[a-z]+\//g,'').slice(0,200)});
}});
// Counts how many of the two color changes reach a picture. Even means its real
// colors. It looks through shadow roots and only at pictures that can be seen.
const pictures=`(()=>{
  const flips=e=>{let n=0;for(let p=e;p;p=p.assignedSlot||p.parentElement||p.getRootNode().host){if(p.nodeType===1&&/#oled-night-(?:flip|restore)/.test(getComputedStyle(p).filter))n++}return n};
  const all=root=>[...root.querySelectorAll('*')].flatMap(e=>e.shadowRoot?[e,...all(e.shadowRoot)]:[e]);
  const nodes=globalThis.__oledPictures||=[];let left=0;const seen=[];
  for(const e of all(document)){
    const turn=e.getAttribute('data-oled-night-turn');if(turn==='read'||e.getAttribute('data-oled-night-scrim')==='read')left++;
    if(!/^(img|video)$/.test(e.localName)||e.localName==='img'&&!(e.complete&&e.naturalWidth))continue;
    const r=Element.prototype.getBoundingClientRect.call(e);if(r.width<60||r.height<60||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)continue;
    let id=nodes.indexOf(e);if(id<0)id=nodes.push(e)-1;
    seen.push({id,odd:flips(e)%2===1,turn,video:e.localName==='video',what:(e.currentSrc||e.poster||'').split('/').pop().split('?')[0].slice(0,50),size:Math.round(r.width)+'x'+Math.round(r.height)});
  }
  return{on:document.documentElement.hasAttribute('data-oled-night-light-invert'),left,seen,time:Math.round(performance.now()),visible:getComputedStyle(document.documentElement).visibility!=='hidden'};
})()`;
try{
  const {id}=await browser.send('Extensions.loadUnpacked',{path:packageDir});await wait(800);
  const options=await browser.open(`chrome-extension://${id}/options.html`);await wait(300);
  const settings=patch=>options.eval(`chrome.storage.sync.set(${JSON.stringify(patch)}).then(()=>1)`);
  const queue=[...urls];
  for(const url of queue){
    const page={url,name:nameOf(url),status:'checked',findings:[]};pages.push(page);
    let tab;
    try{tab=await browser.open();await limit(audit(tab,page,settings),90000,'page')}
    catch(error){page.status='error: '+error.message.slice(0,120)}
    finally{if(tab)await browser.send('Target.closeTarget',{targetId:tab.targetId}).catch(()=>{})}
    for(const error of errors.splice(0))if(error.session===tab?.sessionId&&!page.findings.some(f=>f.detail===error.text))page.findings.push({check:'exception',detail:error.text});
    if(args.includes('--inner')&&page.inner&&urls.includes(url)&&!queue.includes(page.inner))queue.push(page.inner);
    console.log(`${page.name}: ${page.status==='checked'?`${page.mode}, ${page.findings.length} findings`:page.status}`);
    writeFileSync(join(out,`report-${part}.json`),JSON.stringify(pages,null,1));
  }
}finally{await browser.close()}
process.exit(0);

async function audit(tab,page,settings){
  const ev=expression=>tab.eval(expression);
  const shot=async()=>Buffer.from((await browser.send('Page.captureScreenshot',{format:'png'},tab.sessionId)).data,'base64');
  await settings({extensionEnabled:true,globalEnabled:true,lightInvert:true});
  await tab.size(width,height);await browser.send('Page.bringToFront',{},tab.sessionId);
  const loading=new Map(),started=Date.now();
  const watch=async()=>{const now=await limit(ev(pictures),4000,'probe').catch(()=>null);if(now?.on)for(const picture of now.seen){const kept=loading.get(picture.what)||{odd:0,last:null,...picture};if(picture.odd)kept.odd++;kept.last=picture.odd;kept.time||=picture.odd?now.time:0;loading.set(picture.what,kept)}};
  browser.send('Page.navigate',{url:page.url},tab.sessionId).catch(()=>{});
  while(Date.now()-started<4500){await wait(120);await watch()}
  while(Date.now()-started<15000&&await limit(ev('document.readyState'),4000,'load').catch(()=>'')!=='complete')await wait(300);
  await wait(1000);
  await ev(collector);
  for(let i=1;i<=screens;i++){await ev(`scrollTo(0,${i*height*.8})`);await wait(500)}
  await ev('scrollTo(0,0)');await ev('__oledAudit.settle(600,4000)');await wait(500);
  const state=await ev(`({title:document.title,text:(document.body?.innerText||'').length,mode:document.documentElement.hasAttribute('data-oled-night-light-invert')?'inverted':document.documentElement.dataset.oledNightMode||'inactive'})`);
  page.mode=state.mode;page.title=state.title;
  if(/captcha|access denied|robot|just a moment|attention required|unusual traffic|blocked|verification|forbidden|error/i.test(state.title)||state.text<40){page.status=`skipped: ${state.title||'empty page'}`;return}
  page.inner=await ev(`(()=>{
    const here=location.pathname.replace(/\\/$/,'');
    for(const a of document.querySelectorAll('a[href]')){
      if(a.host!==location.host||a.pathname.replace(/\\/$/,'')===here||a.pathname.split('/').join('').length<8||/log.?in|sign|account|cart|checkout|download|logout|\\.(pdf|zip|exe|dmg|jpg|png)$/i.test(a.pathname))continue;
      const r=a.querySelector('img')?.getBoundingClientRect();if(r&&r.width>=120&&r.height>=90)return a.origin+a.pathname;
    }
    return null})()`).catch(()=>null);
  await watch();
  for(const picture of loading.values())if(picture.odd&&picture.last===false)page.findings.push({check:'load-flash',detail:`photo ${picture.what} (${picture.size}) was a negative in ${picture.odd} samples from ${picture.time} ms`});
  const settled=await ev(pictures);
  // These formats have no transparent parts, so none of them can be ink on the page.
  for(const picture of settled.seen)if(settled.on&&picture.odd&&(/\.jpe?g$/i.test(picture.what)||picture.video))page.findings.push({check:'odd-photo',detail:`photo ${picture.what} (${picture.size}) stayed a negative, mark ${picture.turn}`});
  if(settled.left){await wait(1500);const again=await ev(pictures);if(again.left)page.findings.push({check:'leftover-mark',detail:`${again.left} temporary marks stayed`})}
  const pass=async on=>{
    const shots=[],items=new Map();let last=-1;
    for(let i=0;i<screens;i++){
      await ev(`scrollTo({top:${i*height},left:0,behavior:'instant'})`);await wait(500);
      const {y,list}=await ev('({y:scrollY,list:__oledAudit.scan(true)})');if(y===last)break;last=y;
      const found=list.filter(Boolean),first=readPng(await shot());await wait(300);
      const bytes=await shot(),second=readPng(bytes);shots.push(second);
      const moved=new Set(await ev('__oledAudit.movedText()'));
      writeFileSync(join(out,'shots',`${page.name}-${i}-${on?'on':'off'}.png`),bytes);
      for(const it of found){
        const top=it.rect.y-y,key=JSON.stringify([it.kind,it.id,it.line,it.line==null?null:it.text]);
        const previous=items.get(key);
        if(top<0||top+it.rect.height>height||previous&&!previous.covered&&!previous.moving)continue;
        const rect={...it.rect,y:top};items.set(key,{...it,screen:i,rect,moving:moved.has(it.id)||pixelChange(first,rect,second,rect)>=4});
      }
    }
    return{shots,items};
  };
  const on=await pass(true);
  await settings({extensionEnabled:false});await ev('scrollTo(0,0)');await wait(1500);
  const off=await pass(false);
  page.screens=on.shots.length;
  page.textAudit={compared:0,covered:0,unmatched:0,moving:0,coveredOnlyOn:[]};
  for(const [key,item] of on.items){
    const native=off.items.get(key);
    const text=item.kind==='text';
    if(!native||Math.abs(native.rect.width-item.rect.width)>2||Math.abs(native.rect.height-item.rect.height)>2){if(text)page.textAudit.unmatched++;continue}
    if(item.moving||native.moving){if(text)page.textAudit.moving++;continue}
    if(item.covered||native.covered){
      if(text){
        page.textAudit.covered++;
        if(item.covered&&!native.covered)page.textAudit.coveredOnlyOn.push({what:item.what,text:item.text,rect:item.rect,screen:item.screen,nativeRect:native.rect,nativeScreen:native.screen});
      }
      continue;
    }
    // The scroll bar differs between the two, and a late picture has no pair.
    if(!text&&item.rect.x+item.rect.width>width-15)continue;
    if(text)page.textAudit.compared++;
    const view=[on.shots[item.screen],item.rect,off.shots[native.screen],native.rect];
    const found=item.kind==='text'?surfaceTextFindings('text',...view):item.kind==='svgtext'?paintedTextFindings('text',...view):item.kind==='control'?[...lostShapeFindings(...view),...tintedButtonFindings(...view)]:
      item.kind==='icon'?iconFindings(...view):item.kind==='picture'?pictureFindings(...view,item.turn).map(f=>({...f,flips:item.flips})):[];
    for(const f of found)page.findings.push({...f,what:item.what,text:item.text,screen:item.screen,rect:Object.fromEntries(Object.entries(item.rect).map(([k,v])=>[k,Math.round(v)])),nativeScreen:native.screen,nativeRect:native.rect,turn:item.turn});
  }
  if(args.includes('--text-details'))page.textLines=[...on.items].filter(([,item])=>item.kind==='text').map(([key,item])=>({item,native:off.items.get(key)}));
}
