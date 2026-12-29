// Runs at the DOM/event boundary in either browser, without engine internals.
export async function textHoverEvents(){
  const wait=()=>new Promise(resolve=>setTimeout(resolve,180));
  const nodes=[...['first','second','third','fourth','last','control','symbol','cssSymbol','vectorLabel','slottedFirst','slottedSecond'].map(id=>document.getElementById(id)),
    ...document.getElementById('shadowHost').shadowRoot.querySelectorAll('p')];
  const colors=()=>nodes.map(node=>{const style=getComputedStyle(node);return node instanceof SVGElement?style.fill+';'+style.stroke:style.color});
  const before=colors(),steps=[];
  let previous=document.body;
  for(const target of [...nodes,...nodes.slice().reverse()]){
    previous.dispatchEvent(new PointerEvent('pointerout',{bubbles:true,composed:true,relatedTarget:target}));
    target.dispatchEvent(new PointerEvent('pointerover',{bubbles:true,composed:true,relatedTarget:previous}));
    previous=target;
    await wait();
    steps.push(colors());
  }
  await new Promise(resolve=>setTimeout(resolve,450));steps.push(colors());
  const hoverStable=steps.every(step=>JSON.stringify(step)===JSON.stringify(before));
  const slotted=document.getElementById('slottedFirst');
  slotted.firstChild.data+=' updated';slotted.style.paddingLeft='1px';await wait();
  const slotMutationStable=JSON.stringify(colors())===JSON.stringify(before);
  for(const node of [nodes[0],nodes[1],nodes[5]]){
    node.tabIndex=0;node.focus();await wait();steps.push(colors());
  }
  const focusStable=steps.every(step=>JSON.stringify(step)===JSON.stringify(before));
  nodes[1].classList.add('unrelated');await wait();
  const mutationStable=JSON.stringify(colors())===JSON.stringify(before);
  const inserted=document.createElement('p');inserted.textContent='New synthetic inherited text';
  document.getElementById('last').after(inserted);await wait();
  const insertionStable=getComputedStyle(inserted).color===before[0];inserted.remove();
  // An inverted page draws the author's color through its filters, so the green on the
  // screen is judged there: still clearly green and clearly visible on its background.
  const inverted=document.documentElement.hasAttribute('data-oled-night-light-invert'),artwork=[];
  const drawnGreen=shape=>{
    const fill=getComputedStyle(shape).fill;artwork.push(fill);
    if(!inverted)return fill==='rgb(0, 200, 5)'&&getComputedStyle(shape.ownerSVGElement).filter==='none';
    const [r,g,b]=fill.match(/[\d.]+/g).map(Number);
    return g>=120&&g>r*1.8&&g>b*1.8;
  };
  let artworkUpdateStable=true;
  for(const id of ['symbol','cssSymbol']){
    const symbol=document.getElementById(id);symbol.style.color='rgb(0, 200, 5)';await wait();
    const coloredArtwork=drawnGreen(symbol);
    symbol.style.removeProperty('color');await wait();
    artworkUpdateStable&&=coloredArtwork&&JSON.stringify(colors())===JSON.stringify(before);
  }
  const richButton=document.getElementById('richButton'),richShape=document.getElementById('richShape');
  richButton.focus();await wait();
  const restingShape=getComputedStyle(richShape).fill;
  richButton.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,composed:true}));await wait();
  const keyboardGreen=drawnGreen(richShape);
  richButton.dispatchEvent(new KeyboardEvent('keyup',{key:' ',bubbles:true,composed:true}));await wait();
  const keyboardControlStable=keyboardGreen&&getComputedStyle(richShape).fill===restingShape;
  // Dark lettering over a kept picture has to stay dark; the exact shade is the recolor engine's promise.
  const lettering=getComputedStyle(document.getElementById('artText')).color;artwork.push(lettering);
  return {artwork,hoverStable,slotMutationStable,focusStable,mutationStable,insertionStable,artworkUpdateStable,keyboardControlStable,before,steps,
    artworkPreserved:inverted?Math.max(...lettering.match(/[\d.]+/g).slice(0,3).map(Number))<=60:lettering==='rgb(34, 34, 34)'};
}
