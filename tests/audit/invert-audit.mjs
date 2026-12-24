// Opens real pages with "Invert light pages" on, then turns OLED Night off on
// the same page and compares the pixels. It reports text, icons and buttons that
// got hard to see, and pictures that lost their real colors, and it saves both
// screenshots of every screen for a review by eye.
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

const browser=await launchChrome();
try{
  const {id}=await browser.send('Extensions.loadUnpacked',{path:packageDir});await wait(800);
  const options=await browser.open(`chrome-extension://${id}/options.html`);await wait(300);
  const settings=patch=>options.eval(`chrome.storage.sync.set(${JSON.stringify(patch)}).then(()=>1)`);
  for(const url of urls){
    const page={url,name:nameOf(url),status:'checked',findings:[]};pages.push(page);
    let tab;
    try{tab=await browser.open();await limit(audit(tab,page,settings),75000,'page')}
    catch(error){page.status='error: '+error.message.slice(0,120)}
    finally{if(tab)await browser.send('Target.closeTarget',{targetId:tab.targetId}).catch(()=>{})}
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
  await Promise.race([tab.go(page.url),wait(15000)]);await wait(3000);
  await ev(collector);
  for(let i=1;i<=screens;i++){await ev(`scrollTo(0,${i*height*.8})`);await wait(500)}
  await ev('scrollTo(0,0)');await ev('__oledAudit.settle(600,4000)');await wait(500);
  const state=await ev(`({title:document.title,text:document.body.innerText.length,mode:document.documentElement.hasAttribute('data-oled-night-light-invert')?'inverted':document.documentElement.dataset.oledNightMode||'inactive'})`);
  page.mode=state.mode;page.title=state.title;
  if(/captcha|access denied|robot|just a moment|attention required|unusual traffic|blocked|verification|forbidden|error/i.test(state.title)||state.text<40){page.status=`skipped: ${state.title||'empty page'}`;return}
  const pass=async on=>{
    const shots=[],items=new Map();let last=-1;
    for(let i=0;i<screens;i++){
      const y=await ev(`(scrollTo(0,${i*height}),scrollY)`);if(y===last)break;last=y;await wait(500);
      const found=(await ev('__oledAudit.scan(true)')).filter(Boolean),first=readPng(await shot());await wait(300);
      const bytes=await shot(),second=readPng(bytes);shots.push(second);
      writeFileSync(join(out,'shots',`${page.name}-${i}-${on?'on':'off'}.png`),bytes);
      for(const it of found){const top=it.rect.y-y,key=`${it.kind}|${it.id}`;if(top<0||top+it.rect.height>height||items.has(key))continue;const rect={...it.rect,y:top};items.set(key,{...it,screen:i,rect,moving:pixelChange(first,rect,second,rect)>=4})}
    }
    return{shots,items};
  };
  const on=await pass(true);
  await settings({extensionEnabled:false});await ev('scrollTo(0,0)');await wait(1500);
  const off=await pass(false);
  page.screens=on.shots.length;
  for(const [key,item] of on.items){
    const native=off.items.get(key);
    if(!native||item.covered||native.covered||item.moving||native.moving||Math.abs(native.rect.width-item.rect.width)>2||Math.abs(native.rect.height-item.rect.height)>2)continue;
    // The scroll bar differs between the two, and a late picture has no pair.
    if(item.rect.x+item.rect.width>width-15)continue;
    const view=[on.shots[item.screen],item.rect,off.shots[native.screen],native.rect];
    const found=item.kind==='text'?surfaceTextFindings('text',...view):item.kind==='svgtext'?paintedTextFindings('text',...view):item.kind==='control'?[...lostShapeFindings(...view),...tintedButtonFindings(...view)]:
      item.kind==='icon'?iconFindings(...view):item.kind==='picture'?pictureFindings(...view,item.turn):[];
    for(const f of found)page.findings.push({...f,what:item.what,text:item.text,screen:item.screen,rect:Object.fromEntries(Object.entries(item.rect).map(([k,v])=>[k,Math.round(v)])),turn:item.turn});
  }
}
