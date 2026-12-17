import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {wait} from '../lab/browser.mjs';
import {paintedTextFindings,pixelChange,readPng,slowFindings,crop} from './checks.mjs';

const helper=readFileSync(join(import.meta.dirname,'interact.js'),'utf8');
const CHALLENGE=/captcha|access denied|robot check|just a moment|attention required|unusual traffic|blocked/i;
const TYPED='oled night test';
export const SCENARIOS=['idle','mouse','hover','type','open','focus','select','scroll','resize'];

export async function interactPage({browser,settings,url,host,width,height,collector,rounds=3,cpu=4,record}){
  const page={url,host,status:'checked',findings:0,costs:{},longest:{},skipped:[]};
  const costs=Object.fromEntries(SCENARIOS.map(s=>[s,{on:[],off:[]}]));
  const longest=Object.fromEntries(SCENARIOS.map(s=>[s,{on:[],off:[]}]));
  const painted={on:null,off:null};
  for(let round=0;round<rounds;round++){
    for(const state of ['off','on']){
      const run=await runState({browser,settings,url,width,height,collector,cpu,state,paint:round===0});
      if(run.status!=='checked'){page.status=run.status;return finish(page)}
      for(const s of SCENARIOS){
        if(run.cost[s]==null)continue;
        costs[s][state].push(run.cost[s]);longest[s][state].push(run.longest[s]);
      }
      if(run.paint)painted[state]=run.paint;
      for(const s of run.skipped)if(!page.skipped.includes(s))page.skipped.push(s);
    }
  }
  const add=f=>{if(record({page:host,url,what:f.what||'page',text:f.text||'',...f,key:`${host}|${f.check}|${f.what||''}|${f.text||''}`}))page.findings++};
  for(const s of SCENARIOS){
    page.costs[s]=costs[s];page.longest[s]=longest[s];
    for(const f of slowFindings(s,costs[s].on,costs[s].off))add({...f,detail:`${f.detail}; longest task ${Math.max(...longest[s].on)} ms vs ${Math.max(...longest[s].off)} ms`});
  }
  if(painted.on&&painted.off)for(const f of paintFindings(painted.on,painted.off))add(f);
  return finish(page);
}

function finish(page){
  console.log(`${page.status==='checked'?(page.findings?'FIND':'OK  '):'SKIP'} interact ${page.host}: ${page.status==='checked'?page.findings+' findings':page.status}`);
  return page;
}

async function runState({browser,settings,url,width,height,collector,cpu,state,paint}){
  await settings({extensionEnabled:true,globalEnabled:state==='on'});
  const tab=await browser.open();
  const send=(method,params={})=>browser.send(method,params,tab.sessionId);
  const ev=expr=>tab.eval(expr);
  const shot=async()=>readPng(Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  const mouse=(type,x,y,extra={})=>send('Input.dispatchMouseEvent',{type,x,y,...extra});
  const click=async(x,y,clickCount=1)=>{await mouse('mouseMoved',x,y);await mouse('mousePressed',x,y,{button:'left',clickCount});await mouse('mouseReleased',x,y,{button:'left',clickCount})};
  const key=async(k,code=k,vk=0,text)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',key:k,code,windowsVirtualKeyCode:vk,...(text?{text,unmodifiedText:text}:{})});await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,windowsVirtualKeyCode:vk})};
  const result={status:'checked',cost:{},longest:{},paint:paint?{}:null,skipped:[]};
  const load=async()=>{
    await tab.go(url);await wait(2500);
    await ev(collector);await ev(helper);await ev('__oledAudit.settle(800,8000)');
    await send('Emulation.setCPUThrottlingRate',{rate:1});
  };
  try{
    await tab.size(width,height);await send('Performance.enable');
    await load();
    const title=await ev('document.title');
    if(CHALLENGE.test(title)){result.status='challenged';return result}
    if(state==='on'&&!await ev('__oledAudit.active()')){result.status='inactive';return result}
    const metrics=async()=>Object.fromEntries((await send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
    const measure=async(name,act)=>{
      const href=await ev('__oledInteract.href()');
      await ev('__oledInteract.startLong()');
      await send('Emulation.setCPUThrottlingRate',{rate:cpu});
      const before=await metrics();
      const done=await act();
      await wait(500);
      const after=await metrics();
      await send('Emulation.setCPUThrottlingRate',{rate:1});
      const long=await ev('__oledInteract.stopLong()');
      if(done===false){result.skipped.push(name);return}
      const ms=k=>(after[k]-before[k])*1000;
      result.cost[name]=Math.round(ms('ScriptDuration')+ms('RecalcStyleDuration')+ms('LayoutDuration'));
      result.longest[name]=long;
      if(await ev('__oledInteract.href()')!==href){result.skipped.push(name+' (left page)');delete result.cost[name];await load()}
    };
    await measure('idle',()=>wait(3000));
    await measure('mouse',async()=>{for(let y=1;y<=5;y++)for(let x=1;x<=6;x++){await mouse('mouseMoved',width*x/7,height*y/6);await wait(60)}});
    await mouse('mouseMoved',2,2);
    const hovers=await ev('__oledInteract.hovers()');
    await measure('hover',async()=>{
      if(!hovers.length)return false;
      for(const [i,h] of hovers.entries()){
        const before=paint?new Set(await ev('__oledAudit.visibleText()')):null;
        await mouse('mouseMoved',h.x,h.y);await wait(450);
        if(paint)result.paint['hover '+i]=await shown(ev,shot,before,height);
        await mouse('mouseMoved',2,2);await wait(150);
      }
    });
    const field=await ev('__oledInteract.field()');
    await measure('type',async()=>{
      if(!field)return false;
      const cx=field.rect.x+Math.min(field.rect.width/2,60),cy=field.rect.y+field.rect.height/2;
      if(paint&&field.placeholder)result.paint.placeholder={png:await shot(),rect:pad(field.rect,-3),what:field.what};
      await click(cx,cy);await wait(200);
      for(const ch of TYPED){await key(ch,'',0,ch);await wait(80)}
      for(let i=0;i<4;i++){await key('Backspace','Backspace',8);await wait(80)}
      await wait(400);
      await key('Escape','Escape',27);await ev('__oledInteract.blur()');
      if(paint){await mouse('mouseMoved',2,2);await wait(300);result.paint.typed={png:await shot(),rect:pad(field.rect,-3),what:field.what}}
    });
    await mouse('mouseMoved',2,2);
    const openers=await ev('__oledInteract.openers()');
    await measure('open',async()=>{
      if(!openers.length)return false;
      for(const [i,o] of openers.entries()){
        const x=o.rect.x+o.rect.width/2,y=o.rect.y+o.rect.height/2;
        const before=paint?new Set(await ev('__oledAudit.visibleText()')):null;
        await click(x,y);await wait(600);
        if(paint)result.paint['open '+i]=await shown(ev,shot,before,height);
        await key('Escape','Escape',27);await wait(150);
        if(await ev(`__oledInteract.expanded(${x},${y})`)){await click(x,y);await wait(200)}
        await ev('__oledInteract.blur()');
      }
    });
    await ev('scrollTo(0,0)');
    const focusSteps=[];
    await measure('focus',async()=>{
      let before=paint?await shot():null;
      for(let i=0;i<10;i++){
        await key('Tab','Tab',9);await wait(180);
        if(!paint)continue;
        const f=await ev('__oledInteract.focused()'),after=await shot();
        if(f&&f.scroll===0){const r=pad(f.rect,4);focusSteps.push({what:f.what,change:pixelChange(after,r,before,r),png:after,rect:r})}
        before=after;
      }
      await ev('__oledInteract.blur()');
    });
    if(paint)result.paint.focus=focusSteps;
    await ev('scrollTo(0,0)');
    const para=await ev('__oledInteract.paragraph()');
    await measure('select',async()=>{
      if(!para)return false;
      const before=paint?await shot():null;
      await click(para.rect.x+Math.min(20,para.rect.width/2),para.rect.y+para.rect.height/2,3);await wait(300);
      if(paint){const after=await shot();result.paint.select={what:para.what,text:para.text,change:pixelChange(after,para.rect,before,para.rect),png:after,rect:para.rect}}
      await ev('__oledInteract.blur()');
    });
    await measure('scroll',async()=>{for(let i=0;i<6;i++){await mouse('mouseWheel',width/2,height/2,{deltaX:0,deltaY:500});await wait(200)}await ev('scrollTo(0,0)')});
    await measure('resize',async()=>{await tab.size(Math.round(width*.7),height);await wait(800);await tab.size(width,height);await wait(800)});
  }catch(error){result.status='error: '+error.message.slice(0,120)}
  finally{await browser.send('Target.closeTarget',{targetId:tab.targetId}).catch(()=>{})}
  return result;
}

const pad=(r,n)=>({x:r.x-n,y:r.y-n,width:r.width+n*2,height:r.height+n*2});

async function shown(ev,shot,before,height){
  const items=(await ev('__oledAudit.scan()')).filter(i=>(i.kind==='text'||i.kind==='svgtext')&&!before.has(i.id)&&i.rect.y>=0&&i.rect.y+i.rect.height<=height);
  return{items,png:items.length?await shot():null};
}

export function paintFindings(on,off){
  const out=[];
  const text=(check,a,b,what)=>{for(const f of paintedTextFindings(check,a.png,a.rect,b.png,b.rect))out.push({...f,what,crops:{on:crop(a.png,a.rect),off:crop(b.png,b.rect)}})};
  if(on.typed&&off.typed)text('typed text',on.typed,off.typed,on.typed.what);
  if(on.placeholder&&off.placeholder)text('placeholder',on.placeholder,off.placeholder,on.placeholder.what);
  for(const key of Object.keys(on).filter(k=>/^(hover|open) /.test(k))){
    const a=on[key],b=off[key];if(!a?.png||!b?.png)continue;
    for(const item of a.items){
      const match=b.items.find(n=>n.text===item.text);if(!match)continue;
      for(const f of paintedTextFindings(key.startsWith('hover')?'popup':'opened panel',a.png,item.rect,b.png,match.rect))out.push({...f,what:item.what,text:item.text,crops:{on:crop(a.png,item.rect),off:crop(b.png,match.rect)}});
    }
  }
  for(const [i,a] of (on.focus||[]).entries()){
    const b=off.focus?.[i];
    if(b&&a.what===b.what&&b.change>=6&&a.change<2)out.push({check:'focus ring',what:a.what,text:'',detail:`focus changes ${a.change.toFixed(1)} of the element's pixels with OLED Night, ${b.change.toFixed(1)} without`,crops:{on:crop(a.png,a.rect),off:crop(b.png,b.rect)}});
  }
  if(on.select&&off.select&&on.select.text===off.select.text&&off.select.change>=6&&on.select.change<2)
    out.push({check:'selection',what:on.select.what,text:on.select.text,detail:`selecting text changes ${on.select.change.toFixed(1)} with OLED Night, ${off.select.change.toFixed(1)} without`,crops:{on:crop(on.select.png,on.select.rect),off:crop(off.select.png,off.select.rect)}});
  return out;
}
