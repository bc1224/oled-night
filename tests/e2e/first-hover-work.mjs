// Real unpacked runtime and native pointer input on a synthetic page with a very large stylesheet.
// The first pointer crossing must not analyze every hover rule of the page while the pointer
// waits, preparing that analysis must not block the page either, and a stylesheet that changes
// after it was prepared must be read again.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {launchChrome,wait} from '../lab/browser.mjs';
import {ACTIVE,ENGINE,readCounts} from '../lab/engine.mjs';

const root=resolve(import.meta.dirname,'../..');
const filler=Array.from({length:14000},(_,i)=>`.u${i}:hover{color:#${(i%4096).toString(16).padStart(3,'0')}}.v${i}:hover .w${i}{background-color:#eee;padding:1px}`).join('\n');
const cards=Array.from({length:6},(_,i)=>`<div class="card" id="card${i}"><span class="title" id="title${i}">Card ${i}</span> <span class="body">Card body</span></div>`).join('');
// A page that is already dark is recolored whichever engine draws light pages.
const [paper,ink,panel]=ENGINE.lightInvert?['#121212','#e6e6e6','#1e1e1e']:['#fff','#202122','#f8f9fa'];
const fixture=`<!doctype html><html><head><style>
body{margin:0;background:${paper};color:${ink};font:15px sans-serif}
main{padding:60px 120px}.card{background:${panel};border:1px solid #ccc;padding:12px;margin:0 0 24px}
${filler}
@media (min-width:1px){@supports (display:block){.card:hover .title{color:#c00}}}
</style></head><body><main>${cards}</main><script>
window.tasks=[];new PerformanceObserver(l=>{for(const e of l.getEntries())tasks.push(Math.round(e.duration))}).observe({type:'longtask'});
const late=new CSSStyleSheet();late.replaceSync('.unrelated:hover{color:#123}');document.adoptedStyleSheets=[late];
</script></body></html>`;
let browser;
try{
  browser=await launchChrome({onEvent:m=>{if(m.method==='Fetch.requestPaused')browser.send('Fetch.fulfillRequest',{requestId:m.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/html'}],body:Buffer.from(fixture).toString('base64')},m.sessionId).catch(()=>{})}});
  const {id}=await browser.send('Extensions.loadUnpacked',{path:resolve(process.env.EXT_PATH||root)});
  const options=await browser.open(`chrome-extension://${id}/options.html`);
  await options.eval(`chrome.storage.sync.set({extensionEnabled:true,globalEnabled:true,appearance:'oled',brightness:88})`);
  const page=await browser.open();
  await browser.send('Fetch.enable',{patterns:[{urlPattern:'*'}]},page.sessionId);
  await page.size(1280,900);
  await browser.send('Profiler.enable',{},page.sessionId);
  await browser.send('Profiler.startPreciseCoverage',{callCount:true,detailed:false},page.sessionId);
  await page.go('https://hover.example.test/');
  for(let i=0;i<60&&!await page.eval(ACTIVE);i++)await wait(250);
  assert.equal(await page.eval(ACTIVE),true,'extension active');
  // Analyzed selectors since the last call: one splitCompounds call per state selector.
  const analyzed=async()=>readCounts((await browser.send('Profiler.takePreciseCoverage',{},page.sessionId)).result).splitCompounds||0;
  let prepared=0;
  for(let i=0,quiet=0;i<80&&quiet<4;i++){const n=await analyzed();prepared+=n;quiet=n||!prepared&&i<20?0:quiet+1;await wait(250)}
  const at=id=>page.eval(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const color=id=>page.eval(`getComputedStyle(document.getElementById('${id}')).color`);
  const resting=await color('title2');
  await page.eval(`tasks.length=0;1`);
  let box=await at('card2');
  await page.hover(box.x,box.y);await wait(500);
  const during=await analyzed(),tasks=await page.eval(`tasks.slice()`);
  console.log(`selectors analyzed before the first hover ${prepared}, during it ${during}; long tasks ${JSON.stringify(tasks)} ms`);
  assert.equal(during,0,'the first hover waits for no stylesheet analysis');
  assert.ok(prepared>=28000,'the analysis was prepared ahead of the hover');
  assert.ok(Math.max(0,...tasks)<100,`first hover blocked the page for ${Math.max(0,...tasks)} ms`);
  assert.notEqual(await color('title2'),resting,'the nested card hover rule still paints its title');
  // Same number of rules, different rules: the prepared answer no longer holds.
  const lum=c=>{const [r,g,b]=c.match(/[\d.]+/g).slice(0,3).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
  const contrast=async card=>{const [fg,bg]=await page.eval(`[getComputedStyle(document.getElementById('title${card}')).color,getComputedStyle(document.getElementById('card${card}')).backgroundColor]`);
    return (Math.max(lum(fg),lum(bg))+.05)/(Math.min(lum(fg),lum(bg))+.05)};
  for(const [card,change] of [
    [3,`late.replaceSync('#card3:hover .title{color:#111}')`],
    [4,`late.deleteRule(0);late.insertRule('#card4:hover .title{color:#111}',0)`],
  ]){
    await page.hover(1270,8);await wait(300);
    await page.eval(`${change};1`);await wait(100);
    await analyzed();
    box=await at(`card${card}`);await page.hover(box.x,box.y);await wait(500);
    const again=await analyzed();
    console.log(`replaced rule for card ${card}: selectors analyzed again ${again}, title contrast ${(await contrast(card)).toFixed(2)}`);
    assert.ok(again>0&&again<50,`only the replaced sheet is analyzed again, not ${again} selectors`);
    assert.ok(await contrast(card)>=4.5,'the replaced hover rule stays readable');
  }
  console.log('PASS first hover does no page-wide stylesheet analysis');
}finally{await browser?.close()}
