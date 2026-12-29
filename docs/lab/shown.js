// When a light page is inverted, getComputedStyle still answers with the page's own
// colors and filters change what is seen. This returns a getComputedStyle for that
// window that answers with the color on the screen: each color goes through the very
// filters that lie over its element, drawn by the browser itself.
function OLEDShownColors(win){
  if(win.getComputedStyle.shown)return win.getComputedStyle;
  const real=win.getComputedStyle.bind(win), seen=new Map();
  let ink;
  const names=new Set(['color','backgroundColor','fill','stroke','caretColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','outlineColor','textDecorationColor','webkitTextFillColor']);
  const camel=name=>name.replace(/^-webkit-/,'webkit-').replace(/-([a-z])/g,(m,c)=>c.toUpperCase());
  const filtersOver=(element,pseudo)=>{
    const list=[];
    if(pseudo)list.push(real(element,pseudo).filter);
    for(let node=element;node;node=node.assignedSlot||node.parentElement||node.getRootNode().host)list.push(real(node).filter);
    return list.filter(value=>value.includes('oled-night-'));
  };
  const shown=(value,filters)=>{
    if(!filters.length||!/^(rgb|color|ok|lab|lch)/.test(value))return value;
    const key=filters.join()+value; if(seen.has(key))return seen.get(key);
    const alpha=value.match(/[,\/]\s*([\d.]+)\)$/), clear=/^rgba|\//.test(value)&&alpha?+alpha[1]:1;
    if(!clear)return value;
    if(!ink){const paint=win.document.createElement('canvas'); paint.width=paint.height=3; ink=paint.getContext('2d',{willReadFrequently:true})}
    let color=clear===1?value:value.replace(/^rgba\((.*),[^,]*\)$/,'rgb($1)').replace(/\s*\/[^)]*\)/,')');
    for(const filter of filters){
      ink.reset(); ink.filter=filter; ink.fillStyle=color; ink.fillRect(0,0,3,3);
      const [r,g,b]=ink.getImageData(1,1,1,1).data; color='rgb('+r+', '+g+', '+b+')';
    }
    if(clear<1)color=color.replace('rgb(','rgba(').replace(')',', '+clear+')');
    seen.set(key,color); return color;
  };
  const read=(element,pseudo)=>{
    const style=real(element,pseudo);
    let filters;
    return new Proxy(style,{get(target,name){
      if(name==='getPropertyValue')return key=>names.has(camel(key))?shown(target.getPropertyValue(key),filters||=filtersOver(element,pseudo)):target.getPropertyValue(key);
      const value=target[name];
      if(typeof value==='function')return value.bind(target);
      return names.has(name)?shown(value,filters||=filtersOver(element,pseudo)):value;
    }});
  };
  read.shown=true;
  // What a color drawn inside this element looks like on the screen.
  read.through=(element,color)=>shown(color,filtersOver(element));
  return read;
}
