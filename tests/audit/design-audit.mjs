import {createServer} from 'node:http';
import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {extname,join,resolve} from 'node:path';
import {launchChrome,wait} from '../lab/browser.mjs';
import {interactPage} from './interact.mjs';
import {parse,composite,inkContrast,pixelChange,textFindings,controlFindings,iconFindings,switchFindings,paintedTextFindings,freezeFindings,backdropFindings,surfaceTextFindings,lostShapeFindings,readPng,crop} from './checks.mjs';

const root=resolve(import.meta.dirname,'../..');
const args=process.argv.slice(2);
const flag=name=>args.includes(name);
const values=name=>args.flatMap((a,i)=>a===name&&args[i+1]?[args[i+1]]:[]);
const value=(name,fallback)=>values(name)[0]??fallback;
const stamp=new Date().toISOString().replace(/[:.]/g,'-');
const out=resolve(value('--out',join(root,'dist/audit',stamp)));
const packageDir=resolve(value('--package',join(root,'dist/chrome')));
const width=1280,height=900,screens=3;
if(!existsSync(join(packageDir,'manifest.json')))throw Error(`No extension package at ${packageDir}. Run node tools/package.mjs first.`);
mkdirSync(out,{recursive:true});

let server,fixtureBase;
const isFixture=url=>Boolean(fixtureBase)&&url.startsWith(fixtureBase);
async function fixtureUrls(){
  const dir=join(root,'tests/e2e/site');
  const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.woff2':'font/woff2'};
  server=createServer((req,res)=>{const path=join(dir,decodeURIComponent(new URL(req.url,'http://x').pathname));if(!path.startsWith(dir)||!existsSync(path)){res.writeHead(404);res.end();return}res.writeHead(200,{'content-type':types[extname(path)]||'application/octet-stream'});res.end(readFileSync(path))});
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  fixtureBase=`http://127.0.0.1:${server.address().port}/`;
  const pick=values('--fixture');
  return readdirSync(dir).filter(f=>f.endsWith('.html')&&(!pick.length||pick.includes(f))).map(f=>fixtureBase+f);
}
const livePages=()=>JSON.parse(readFileSync(join(import.meta.dirname,'pages.json'),'utf8'));
const urls=[...values('--url'),...(flag('--all')?livePages():[]),...(flag('--fixtures')||flag('--all')?await fixtureUrls():[]),...(!values('--url').length&&!flag('--fixtures')&&!flag('--all')?livePages():[])];
const collector=readFileSync(join(import.meta.dirname,'collect.js'),'utf8');

const frameSinks=new Map();
const browser=await launchChrome({onEvent:msg=>{if(msg.method!=='Page.screencastFrame')return;const sink=frameSinks.get(msg.sessionId);browser?.send('Page.screencastFrameAck',{sessionId:msg.params.sessionId},msg.sessionId).catch(()=>{});if(sink)sink.push({at:performance.now(),data:msg.params.data})}});
const findings=[],pages=[],seen=new Set();
const record=finding=>{if(seen.has(finding.key))return false;seen.add(finding.key);findings.push(finding);return true};
try{
  const {id}=await browser.send('Extensions.loadUnpacked',{path:packageDir});
  await wait(800);
  const worker=(await browser.send('Target.getTargets')).targetInfos.find(t=>t.type==='service_worker'&&t.url.startsWith(`chrome-extension://${id}/`));
  const {sessionId:workerSession}=await browser.send('Target.attachToTarget',{targetId:worker.targetId,flatten:true});
  const settings=async patch=>{const r=await browser.send('Runtime.evaluate',{expression:`chrome.storage.sync.set(${JSON.stringify(patch)}).then(()=>true)`,awaitPromise:true,returnByValue:true},workerSession);if(r.exceptionDetails)throw Error('settings write failed')};
  const interact=flag('--interact')||flag('--interact-only');
  for(const url of urls){
    if(!flag('--interact-only'))pages.push(await auditPage(url,settings));
    if(interact)pages.push(await interactPage({browser,settings,url,host:hostOf(url),width,height,collector,rounds:+value('--rounds',3),cpu:+value('--cpu',4),record}));
  }
}finally{await browser.close();server?.close()}

function hostOf(url){return url.startsWith(fixtureBase||'\0')?'fixture/'+url.slice(fixtureBase.length):new URL(url).hostname+new URL(url).pathname.replace(/\/$/,'')}

async function auditPage(url,settings){
  const host=hostOf(url);
  const page={url,host,status:'checked',findings:0,checked:{}};
  let tab;
  try{
    await settings({extensionEnabled:true,globalEnabled:true});
    tab=await browser.open();await tab.size(width,height);
    const capture=async()=>readPng(Buffer.from((await browser.send('Page.captureScreenshot',{format:'png'},tab.sessionId)).data,'base64'));
    const shot=()=>capture();
    const pass=async ids=>{
      const shots=[],items=new Map(),backdrops=[];let last=-1;
      for(let i=0;i<screens;i++){
        const y=await ev(`(scrollTo(0,${i*height}),scrollY)`);if(y===last)break;last=y;await wait(450);
        const list=(ids?await ev(`__oledAudit.again(${JSON.stringify(ids)})`):await ev('__oledAudit.scan()')).filter(Boolean);
        const first=await capture();await wait(400);const second=await capture();shots.push(second);
        if(!ids && !i)backdrops.push(...backdropFindings(first,second));
        for(const it of list){const top=it.rect.y-y,key=(it.kind||'')+'|'+it.id;if(top<0||top+it.rect.height>height||items.has(key))continue;const rect={...it.rect,y:top};items.set(key,{...it,screen:shots.length-1,rect,moving:pixelChange(first,rect,second,rect)>=4})}
      }
      await ev('scrollTo(0,0)');await wait(250);
      return{shots,items,backdrops};
    };
    const ev=expr=>tab.eval(expr);
    const hover=(x,y)=>tab.hover(x,y);
    const flash=await loadFlash(tab,url);
    await tab.go(url);await wait(2500);
    await ev(collector);await ev('__oledAudit.settle()');
    for(let i=1;i<screens;i++){await ev(`scrollTo(0,${i*height})`);await wait(700)}
    await ev('scrollTo(0,0)');await ev('__oledAudit.settle(600,6000)');await wait(400);
    const state=await ev(`({active:__oledAudit.active(),title:document.title,count:document.querySelectorAll('*').length})`);
    if(/captcha|access denied|robot check|just a moment|attention required|unusual traffic|blocked/i.test(state.title)||!state.active){page.status=state.active?'challenged':'inactive';return page}
    const on=await pass(null),onItems=[...on.items.values()];
    const onHover=await hoverSweep(ev,shot,hover);
    await ev('__oledAudit.startGaps()');await settings({globalEnabled:false});await wait(1500);
    const offGap=await ev('__oledAudit.stopGaps()');
    if(await ev('__oledAudit.active()')){page.status='did not turn off';return page}
    await ev('__oledAudit.settle(600,6000)');await ev('scrollTo(0,0)');await wait(300);
    const off=await pass([...new Set(onItems.map(i=>i.id))]),offItems=new Map([...off.items.values()].map(i=>[i.id,i]));
    const offHover=await hoverSweep(ev,shot,hover);
    await ev('__oledAudit.startGaps()');await settings({globalEnabled:true});await wait(4000);
    const onGap=await ev('__oledAudit.stopGaps()');
    const add=(item,list,onShot,offShot,onRect,offRect)=>{for(const f of list)if(record({page:host,url,...f,what:item.what,text:item.text,key:`${host}|${f.check}|${item.what}|${item.text}`,crops:findings.length<400?{on:crop(onShot,onRect),off:crop(offShot,offRect)}:null}))page.findings++};
    const norm=i=>({ink:parse(i.ink),backdrop:composite(i.layers),imageBackdrop:i.imageBackdrop,size:i.size,weight:i.weight,fill:parse(i.fill)});
    for(const item of onItems){
      const native=offItems.get(item.id);if(!native||item.covered||native.covered||item.moving||native.moving)continue;
      const onShot=on.shots[item.screen],offShot=off.shots[native.screen],args=[onShot,offShot,item.rect,native.rect];
      page.checked[item.kind]=(page.checked[item.kind]||0)+1;
      if(item.kind==='text')add(item,item.imageBackdrop||native.imageBackdrop?surfaceTextFindings('image-text',onShot,item.rect,offShot,native.rect):textFindings(norm(item),norm(native),{on:inkContrast(onShot,item.rect),off:inkContrast(offShot,native.rect)}),...args);
      else if(item.kind==='svgtext')add(item,paintedTextFindings('readable',onShot,item.rect,offShot,native.rect),...args);
      else if(item.kind==='control')add(item,[...controlFindings(norm(item),norm(native)),...lostShapeFindings(onShot,item.rect,offShot,native.rect)],...args);
      else if(item.kind==='icon')add(item,iconFindings(onShot,item.rect,offShot,native.rect),...args);
      else if(item.kind==='switch')add(item,switchFindings(onShot,item.rect,offShot,native.rect,item.checked),...args);
    }
    for(const [index,shown] of onHover.entries()){
      const native=offHover[index];
      for(const item of shown.items){
        const match=native?.items.find(n=>n.text===item.text);if(!match)continue;
        for(const f of paintedTextFindings('popup',shown.png,item.rect,native.png,match.rect))if(record({page:host,url,...f,what:item.what,text:item.text,key:`${host}|popup|${item.what}|${item.text}`,crops:{on:crop(shown.png,item.rect),off:crop(native.png,match.rect)}}))page.findings++;
      }
    }
    const filledOn=await filledFields(tab,shot);
    if(filledOn.length){
      await settings({globalEnabled:false});await wait(1200);
      const filledOff=await filledFields(tab,shot);
      page.checked.field=filledOn.length;
      for(const [index,shown] of filledOn.entries()){const native=filledOff[index];if(!shown||!native)continue;
        for(const f of surfaceTextFindings('filled-field',shown.png,shown.rect,native.png,native.rect))if(record({page:host,url,...f,what:shown.what,text:'Sample 27',key:`${host}|filled-field|${shown.what}`,crops:{on:crop(shown.png,shown.rect),off:crop(native.png,native.rect)}}))page.findings++}
    }
    for(const f of [...freezeFindings('turning off',offGap),...freezeFindings('turning on',onGap)])if(record({page:host,url,...f,what:'page',text:'',key:`${host}|freeze|${f.detail.split(':')[0]}`}))page.findings++;
    page.gaps={on:onGap,off:offGap};page.flash=flash.summary;
    const viewport={x:0,y:0,width,height};
    for(const f of on.backdrops)if(record({page:host,url,...f,what:'page',text:'',key:`${host}|backdrop`,crops:{on:crop(on.shots[0],viewport,0),off:crop(off.shots[0],viewport,0)}}))page.findings++;
    for(const f of flash.findings)if(record({page:host,url,...f,what:'page',text:'',key:`${host}|flash`,crops:{on:f.png,off:null}}))page.findings++;
  }catch(error){page.status='error: '+error.message.slice(0,120)}
  finally{if(tab)await browser.send('Target.closeTarget',{targetId:tab.targetId}).catch(()=>{})}
  console.log(`${page.status==='checked'?(page.findings?'FIND':'OK  '):'SKIP'} ${host}: ${page.status==='checked'?page.findings+' findings':page.status}`);
  return page;
}

async function filledFields(tab,shot){
  const send=(method,params={})=>browser.send(method,params,tab.sessionId),out=[];
  const count=await tab.eval(`(()=>{const list=globalThis.__oledFields??=[...document.querySelectorAll('input:is([type=text],[type=email],[type=search],[type=tel],:not([type])),textarea')].filter(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n);return r.width>=60&&r.height>=16&&s.visibility==='visible'&&+s.opacity>.5&&!n.disabled&&!n.readOnly&&!n.value}).slice(0,4);return list.length})()`);
  if(!count)return out;
  await send('DOM.enable');await send('CSS.enable');
  for(let i=0;i<count;i++){
    const {result}=await send('Runtime.evaluate',{expression:`__oledFields[${i}]`});
    try{
      await send('DOM.getDocument',{depth:0});
      const {nodeId}=await send('DOM.requestNode',{objectId:result.objectId}),force=states=>send('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:states});
      const announce=value=>tab.eval(`(n=>{n.value=${JSON.stringify(value)};for(const type of ['input','change'])n.dispatchEvent(new Event(type,{bubbles:true}))})(__oledFields[${i}])`);
      await tab.eval(`__oledFields[${i}].scrollIntoView({block:'center'})`);
      await force(['autofill']);await announce('Sample 27');await wait(700);
      const place=await tab.eval(`(n=>{const r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,top=document.elementFromPoint(x,y),s=getComputedStyle(n),left=parseFloat(s.paddingLeft)+parseFloat(s.borderLeftWidth),pen=document.createElement('canvas').getContext('2d');pen.font=s.font;return{shown:n===top||n.contains(top)||n.getRootNode()!==document,what:n.localName+(n.id?'#'+n.id:n.name?'[name='+n.name+']':''),rect:{x:r.x+left,y:r.y+3,width:Math.min(pen.measureText(n.value).width,r.width-left-3),height:r.height-6}}})(__oledFields[${i}])`);
      out[i]=place.shown?{...place,png:await shot()}:null;
      await force([]);await announce('');
    }catch{out[i]=null}
  }
  await send('CSS.disable');await send('DOM.disable');await tab.eval('scrollTo(0,0)');
  return out;
}

async function loadFlash(tab,url){
  const frames=[];
  await tab.go('data:text/html,<body style="background:%23000;margin:0"></body>');
  frameSinks.set(tab.sessionId,frames);
  await browser.send('Emulation.setCPUThrottlingRate',{rate:4},tab.sessionId);
  await browser.send('Page.startScreencast',{format:'png',maxWidth:320,maxHeight:225,everyNthFrame:1},tab.sessionId);
  const start=performance.now();
  await browser.send('Page.navigate',{url},tab.sessionId);
  await wait(isFixture(url)?3000:6000);
  await browser.send('Page.stopScreencast',{},tab.sessionId).catch(()=>{});
  await browser.send('Emulation.setCPUThrottlingRate',{rate:1},tab.sessionId);
  frameSinks.delete(tab.sessionId);
  const measured=frames.map(f=>({at:Math.round(f.at-start),bright:brightShare(readPng(Buffer.from(f.data,'base64'))),data:f.data}));
  const last=measured.at(-1),worst=measured.reduce((a,b)=>!a||b.bright>a.bright?b:a,null);
  const summary={frames:measured.length,worst:worst?{at:worst.at,bright:+worst.bright.toFixed(2)}:null,final:last?+last.bright.toFixed(2):null};
  const findings=worst&&last&&worst.bright>=.3&&last.bright<.15?[{check:'flash',detail:`${Math.round(worst.bright*100)}% of the screen bright at ${worst.at} ms while loading (settles at ${Math.round(last.bright*100)}%)`,png:worst.data}]:[];
  return{summary,findings};
}
function brightShare(png){let bright=0,total=0;for(let i=0;i<png.data.length;i+=16){total++;if(.2126*png.data[i]+.7152*png.data[i+1]+.0722*png.data[i+2]>190)bright++}return total?bright/total:0}

async function hoverSweep(ev,shot,hover){
  const targets=await ev('__oledAudit.hoverTargets()'),out=[];
  for(const target of targets){
    const before=new Set(await ev('__oledAudit.visibleText()'));
    await hover(target.x,target.y);
    await wait(500);
    const now=(await ev('__oledAudit.scan()')).filter(i=>(i.kind==='text'||i.kind==='svgtext')&&!before.has(i.id)&&i.rect.y<height);
    out.push({items:now,png:now.length?await shot():null});
    await hover(2,2);await wait(200);
  }
  return out;
}

const previous=value('--compare')?JSON.parse(readFileSync(resolve(value('--compare')),'utf8')):null;
const coarse=f=>f.page.startsWith('fixture/')?f.key:`${f.page}|${f.check}|${f.what}`;
const tally=list=>{const m=new Map();for(const f of list)m.set(coarse(f),(m.get(coarse(f))||0)+1);return m};
const now=tally(findings),then=tally(previous?.findings||[]);
const grew=new Set([...now].filter(([k,n])=>n>(then.get(k)||0)).map(([k])=>k));
const added=previous?findings.filter(f=>grew.has(coarse(f))):[],resolved=previous?[...then].filter(([k,n])=>n>(now.get(k)||0)).map(([k])=>k):[];
const before={has:key=>!grew.has(coarse(findings.find(f=>f.key===key)||{page:'fixture/',key}))};
const report={checkedAt:new Date().toISOString(),package:packageDir,pages,counts:Object.fromEntries([...new Set(findings.map(f=>f.check))].map(c=>[c,findings.filter(f=>f.check===c).length])),compare:previous?{base:value('--compare'),added:added.length,resolved:resolved.length}:null,findings:findings.map(({crops,...f})=>f)};
writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2));
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const img=b=>b?`<img src="data:image/png;base64,${b}">`:'';
const rows=findings.map(f=>`<tr class="${previous&&!before.has(f.key)?'new':''}"><td>${esc(f.page)}</td><td>${esc(f.check)}</td><td><code>${esc(f.what)}</code><br>${esc(f.text)}</td><td>${esc(f.detail)}</td><td>${img(f.crops?.on)}</td><td>${img(f.crops?.off)}</td></tr>`).join('');
writeFileSync(join(out,'report.html'),`<!doctype html><meta charset="utf-8"><title>OLED Night design audit</title><style>body{font:14px system-ui;margin:24px;background:#fff;color:#111}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;vertical-align:top;text-align:left}img{max-width:320px;max-height:160px;border:1px solid #888}tr.new{background:#fff3cd}code{font-size:12px}</style><h1>OLED Night design audit</h1><p>${esc(report.checkedAt)}. ${findings.length} findings on ${pages.filter(p=>p.status==='checked').length} checked pages. ${previous?`Compared with ${esc(value('--compare'))}: ${added.length} new (highlighted), ${resolved.length} resolved.`:''}</p><p>Skipped: ${esc(pages.filter(p=>p.status!=='checked').map(p=>p.host+' ('+p.status+')').join(', ')||'none')}</p><table><tr><th>Page</th><th>Check</th><th>Element</th><th>Detail</th><th>OLED Night on</th><th>Native</th></tr>${rows}</table>`);
console.log(`\n${findings.length} findings, ${JSON.stringify(report.counts)}${previous?`; ${added.length} new, ${resolved.length} resolved`:''}\nReport: ${join(out,'report.html')}`);
if(flag('--gate')&&previous&&added.length)process.exitCode=1;
