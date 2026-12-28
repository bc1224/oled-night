// The recolor suites describe the per-element engine, so they turn page inverting off.
// OLED_ENGINE=invert runs the same suite with the setting users get by default.
export const ENGINE={lightInvert:process.env.OLED_ENGINE==='invert'};

// For runners that talk to Chrome directly: `call` resolves to the command's result.
export async function pinEngine(call,id){
  const {targetId}=await call('Target.createTarget',{url:`chrome-extension://${id}/options.html`});
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  const expression=`new Promise(done=>{const set=()=>globalThis.chrome?.storage?chrome.storage.sync.set(${JSON.stringify(ENGINE)}).then(()=>done(true)):setTimeout(set,50);set()})`;
  const {exceptionDetails}=await call('Runtime.evaluate',{expression,awaitPromise:true},sessionId);
  if(exceptionDetails)throw Error('Could not choose the engine');
  await call('Target.closeTarget',{targetId});
}
