// The recolor suites describe the per-element engine, so they turn page inverting off.
// OLED_ENGINE=invert runs the same suite with the setting users get by default.
export const ENGINE={lightInvert:process.env.OLED_ENGINE==='invert'};

// For runners that talk to Chrome directly: `call` resolves to the command's result.
export async function pinEngine(call,id){
  const {targetId}=await call('Target.createTarget',{url:`chrome-extension://${id}/options.html`});
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  const expression=`new Promise(done=>{const set=()=>globalThis.chrome?.storage?chrome.storage.sync.set(${JSON.stringify(ENGINE)}).then(()=>done(true)):setTimeout(set,50);set()})`;
  // The page may still be opening, which discards the call without a value.
  let chosen=false;
  for(let tries=0;tries<20&&!chosen;tries++){
    const reply=await call('Runtime.evaluate',{expression,awaitPromise:true},sessionId);
    chosen=reply?.result?.value===true;
    if(!chosen)await new Promise(done=>setTimeout(done,100));
  }
  if(!chosen)throw Error('Could not choose the engine');
  await call('Target.closeTarget',{targetId});
}

// Page-side test that OLED Night is running, whichever engine drew the page.
export const ACTIVE="(document.documentElement.hasAttribute('data-oled-night-root')||document.documentElement.hasAttribute('data-oled-night-light-invert'))";

// Selector for elements either engine has marked.
export const MARKED=ENGINE.lightInvert?['turn','raise','scrim'].map(name=>`[data-oled-night-${name}]`).join(','):'[data-oled-night]';

// Precise-coverage counts by function name. Both engines read one element per call, so the
// inverting engine's readElement counts as decide and the same bounds hold for both.
export function readCounts(result){
  const counts={};
  const add=(name,fn)=>{counts[name]=(counts[name]||0)+fn.ranges[0].count};
  for(const script of result)for(const fn of script.functions){
    if(script.url.endsWith('/content.js'))add(fn.functionName,fn);
    else if(script.url.endsWith('/light-invert.js')&&fn.functionName==='readElement')add('decide',fn);
  }
  return counts;
}
