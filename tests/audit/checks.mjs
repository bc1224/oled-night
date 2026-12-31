import {PNG} from 'pngjs';

export const parse=value=>{const n=String(value||'').match(/[\d.]+/g)?.map(Number)||[];if(n.length<3)return null;return{r:n[0],g:n[1],b:n[2],a:n.length>3?n[3]:1}};
const linear=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4};
export const luminance=c=>.2126*linear(c.r)+.7152*linear(c.g)+.0722*linear(c.b);
export const chroma=c=>(Math.max(c.r,c.g,c.b)-Math.min(c.r,c.g,c.b))/255;
export const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
export const over=(top,base)=>({r:top.r*top.a+base.r*(1-top.a),g:top.g*top.a+base.g*(1-top.a),b:top.b*top.a+base.b*(1-top.a),a:1});
export function hue(c){const r=c.r/255,g=c.g/255,b=c.b/255,max=Math.max(r,g,b),d=max-Math.min(r,g,b);if(!d)return null;const h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;return(h*60+360)%360}
const hueGap=(a,b)=>{const d=Math.abs(a-b)%360;return d>180?360-d:d};

export function nativeTier(ink,backdrop){
  const seen=over(ink,backdrop),x=luminance(seen),y=luminance(backdrop),ratio=contrast(seen,backdrop);
  if(x>y&&(ratio>=3||(x>.8&&chroma(backdrop)>.12)))return 1;
  return ratio>=9?1:ratio>=4.5?.82:.66;
}
export const themedTier=ratio=>ratio>=13?1:ratio>=9?.82:.66;
const largeText=item=>item.size>=24||(item.size>=18.6&&item.weight>=700);

export function textFindings(on,off,painted){
  const out=[];
  if(!on.ink||!off.ink||!on.backdrop||!off.backdrop||on.imageBackdrop||off.imageBackdrop)return out;
  const onSeen=over(on.ink,on.backdrop),offSeen=over(off.ink,off.backdrop);
  const onRatio=contrast(onSeen,on.backdrop),offRatio=contrast(offSeen,off.backdrop),floor=largeText(on)?3:4.5;
  const shown=painted?.on,native=painted?.off;
  if(native!=null&&native<floor)return out;
  if(onRatio<floor&&offRatio>=floor&&(shown==null||shown<floor))out.push({check:'readable',detail:`${onRatio.toFixed(2)}:1 themed, ${offRatio.toFixed(2)}:1 native`});
  const neutral=chroma(offSeen)<.15&&chroma(onSeen)<.15;
  const faded=onRatio<offRatio&&(shown==null||native==null||shown<native);
  if(faded&&neutral&&chroma(on.backdrop)<.1&&chroma(off.backdrop)<.1&&luminance(on.backdrop)<.2&&nativeTier(off.ink,off.backdrop)===1&&themedTier(onRatio)<1&&(shown==null||themedTier(shown)<1))out.push({check:'emphasis',detail:`main text shown as ${themedTier(onRatio)===.66?'muted':'secondary'} grey (${onRatio.toFixed(2)}:1, native ${offRatio.toFixed(2)}:1)`});
  return out;
}

export function controlFindings(on,off){
  const out=[];
  if(!on.fill||!off.fill||off.fill.a<.9)return out;
  const offFill=off.fill,onFill=over(on.fill,on.backdrop||{r:0,g:0,b:0,a:1});
  if(chroma(offFill)>=.2){
    const a=hue(offFill),b=hue(onFill);
    if(chroma(onFill)<chroma(offFill)*.5||b===null||hueGap(a,b)>25)out.push({check:'brand-color',detail:`native ${fmt(offFill)} became ${fmt(onFill)}`});
    else if(luminance(onFill)<luminance(offFill)*.35)out.push({check:'brand-color',detail:`native ${fmt(offFill)} darkened to ${fmt(onFill)}`});
  }else if(luminance(offFill)<.04&&luminance(onFill)>.25)out.push({check:'brand-color',detail:`dark native button ${fmt(offFill)} turned light ${fmt(onFill)}`});
  return out;
}
const fmt=c=>`rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;

export const readPng=bytes=>PNG.sync.read(Buffer.from(bytes));
export function pixels(png,rect){
  const x0=Math.max(0,Math.floor(rect.x)),y0=Math.max(0,Math.floor(rect.y)),x1=Math.min(png.width,Math.ceil(rect.x+rect.width)),y1=Math.min(png.height,Math.ceil(rect.y+rect.height)),out=[];
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*png.width+x)*4;out.push({r:png.data[i],g:png.data[i+1],b:png.data[i+2],a:1})}
  return out;
}
const key=c=>`${c.r>>3},${c.g>>3},${c.b>>3}`;
const distance=(a,b)=>Math.abs(a.r-b.r)+Math.abs(a.g-b.g)+Math.abs(a.b-b.b);
export function mode(list){const counts=new Map();for(const c of list){const k=key(c),e=counts.get(k);if(e)e.n++;else counts.set(k,{c,n:1})}let best=null;for(const e of counts.values())if(!best||e.n>best.n)best=e;return best}

export function paintedContrast(png,rect,backdrop){
  const list=pixels(png,rect);if(list.length<4)return null;
  const bg=backdrop||mode(list)?.c;if(!bg)return null;
  const best=strongestIn(list,bg);
  const share=best.ink?list.filter(c=>key(c)===key(best.ink)).length/list.length:0;
  return{...best,bg,share};
}
export function inkContrast(png,rect){
  const bg=ringBackdrop(png,rect);if(!bg)return null;
  const list=pixels(png,rect).map(c=>contrast(c,bg)).sort((x,y)=>x-y);if(list.length<4)return null;
  return list[list.length-1-Math.max(3,Math.floor(list.length*.003))];
}
export function ringBackdrop(png,rect,pad=4){
  const ring=[...pixels(png,{x:rect.x-pad,y:rect.y-pad,width:rect.width+pad*2,height:pad}),...pixels(png,{x:rect.x-pad,y:rect.y+rect.height,width:rect.width+pad*2,height:pad}),...pixels(png,{x:rect.x-pad,y:rect.y,width:pad,height:rect.height}),...pixels(png,{x:rect.x+rect.width,y:rect.y,width:pad,height:rect.height})];
  return mode(ring)?.c||null;
}

export function pixelChange(onPng,onRect,offPng,offRect){
  const a=pixels(onPng,onRect),b=pixels(offPng,offRect),n=Math.min(a.length,b.length);if(!n)return 0;
  let sum=0;for(let i=0;i<n;i++)sum+=distance(a[i],b[i]);return sum/n/3;
}
export function strongestInk(png,rect,backdrop){
  const list=pixels(png,rect);if(list.length<4||!backdrop)return null;
  return strongestIn(list,backdrop);
}
function strongestIn(list,backdrop){
  const counts=new Map();for(const c of list){if(distance(c,backdrop)<48)continue;const k=key(c),e=counts.get(k);if(e)e.n++;else counts.set(k,{c,n:1})}
  let best=null;for(const e of counts.values())if(e.n>=Math.max(2,list.length*.02)){const ratio=contrast(e.c,backdrop);if(!best||ratio>best.ratio)best={ratio,ink:e.c}}
  return best||{ratio:1,ink:null};
}
const paintedLetters=(png,rect,face)=>{
  const x0=Math.max(0,Math.floor(rect.x)),y0=Math.max(0,Math.floor(rect.y)),x1=Math.min(png.width,Math.ceil(rect.x+rect.width)),y1=Math.min(png.height,Math.ceil(rect.y+rect.height));
  let left=x1,top=y1,right=-1,bottom=-1,count=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*png.width+x)*4;if(contrast({r:png.data[i],g:png.data[i+1],b:png.data[i+2]},face)<4.5)continue;count++;left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)}
  return count<12?null:{x:left-rect.x,y:top-rect.y,width:right-left+1,height:bottom-top+1};
};
const topInk=(png,rect)=>{const list=pixels(png,rect),face=mode(list)?.c;if(!face)return null;const ratios=list.map(c=>contrast(c,face)).sort((x,y)=>y-x);return{face,ratio:ratios[Math.floor(ratios.length*.04)]||1}};
export function surfaceTextFindings(check,onPng,onRect,offPng,offRect){
  const face=mode(pixels(offPng,offRect))?.c,letters=face&&paintedLetters(offPng,offRect,face);if(!letters)return[];
  const at=r=>({x:r.x+letters.x,y:r.y+letters.y,width:letters.width,height:letters.height}),on=topInk(onPng,at(onRect)),off=topInk(offPng,at(offRect));
  return on&&off&&off.ratio>=4.5&&on.ratio<3?[{check,detail:`${on.ratio.toFixed(2)}:1 on ${fmt(on.face)}, native ${off.ratio.toFixed(2)}:1 on ${fmt(off.face)}`}]:[];
}
const faceEdge=(png,rect)=>{
  if(rect.width<24||rect.height<16||rect.width>500||rect.height>120)return null;
  const face=mode(pixels(png,{x:rect.x+4,y:rect.y+4,width:rect.width-8,height:rect.height-8}))?.c,around=ringBackdrop(png,rect);
  return face&&around?{face,ratio:contrast(face,around)}:null;
};
export function lostShapeFindings(onPng,onRect,offPng,offRect){
  const on=faceEdge(onPng,onRect),off=faceEdge(offPng,offRect);
  return on&&off&&off.ratio>=4&&on.ratio<1.5?[{check:'lost-shape',detail:`button face ${off.ratio.toFixed(1)}:1 against its surroundings became ${on.ratio.toFixed(2)}:1 (${fmt(off.face)} to ${fmt(on.face)})`}]:[];
}
export function iconFindings(onPng,onRect,offPng,offRect){
  if(Math.abs(onRect.width-offRect.width)<1&&Math.abs(onRect.height-offRect.height)<1&&pixelChange(onPng,onRect,offPng,offRect)<6)return[];
  const onBg=ringBackdrop(onPng,onRect),offBg=ringBackdrop(offPng,offRect);
  const on=strongestInk(onPng,onRect,onBg),off=strongestInk(offPng,offRect,offBg);
  if(!on||!off||!off.ink)return[];
  return on.ratio<2&&off.ratio>=3?[{check:Math.max(onRect.width,onRect.height)>48?'graphic':'icon',detail:`${on.ratio.toFixed(2)}:1 themed, ${off.ratio.toFixed(2)}:1 native`}]:[];
}

export function switchFindings(onPng,onRect,offPng,offRect,checked){
  const out=[],onBg=ringBackdrop(onPng,onRect),offBg=ringBackdrop(offPng,offRect);
  const track=(png,rect,bg)=>{const list=pixels(png,rect).filter(c=>distance(c,bg)>=24);return mode(list)?.c||bg};
  if(!onBg||!offBg)return out;
  const onTrack=track(onPng,onRect,onBg),offTrack=track(offPng,offRect,offBg);
  const onRatio=contrast(onTrack,onBg),offRatio=contrast(offTrack,offBg);
  if(onRatio<1.5&&offRatio>=1.5)out.push({check:'switch',detail:`track ${onRatio.toFixed(2)}:1 themed, ${offRatio.toFixed(2)}:1 native`});
  if(checked&&chroma(offTrack)>.2&&chroma(onTrack)<.1)out.push({check:'switch',detail:`on-state color ${fmt(offTrack)} lost (${fmt(onTrack)})`});
  return out;
}

export function paintedTextFindings(check,onPng,onRect,offPng,offRect){
  const on=paintedContrast(onPng,onRect,null),off=offPng?paintedContrast(offPng,offRect,null):{ratio:21,ink:{}};
  return on&&on.ink&&off&&off.ink&&on.ratio<4.5&&off.ratio>=4.5?[{check,detail:`${on.ratio.toFixed(2)}:1 ${fmt(on.ink)} on ${fmt(on.bg)}, native ${off.ratio.toFixed(2)}:1`}]:[];
}
export function composite(layers){let base={r:255,g:255,b:255,a:1};for(const layer of layers||[]){const c=parse(layer);if(c)base=over(c,base)}return base}

export const freezeFindings=(label,longest,limit=600)=>longest>limit?[{check:'freeze',detail:`${label}: page blocked for ${Math.round(longest)} ms`}]:[];

export function backdropFindings(first, second) {
  const {width, height} = first;
  if (width !== second.width || height !== second.height) return [];
  const step = 4, cols = new Uint32Array(Math.ceil(width / step)), rows = new Uint32Array(Math.ceil(height / step));
  const light = (data,i) => data[i] >= 235 && data[i+1] >= 235 && data[i+2] >= 235;
  let dark = 0;
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < cols.length; x++) {
    const i = (y * width + x) * step * 4;
    if (light(first.data,i) && light(second.data,i)) { cols[x]++; rows[y]++; }
    if (.2126 * second.data[i] + .7152 * second.data[i+1] + .0722 * second.data[i+2] < 45) dark++;
  }
  if (dark < rows.length * cols.length * .2) return [];
  for (const [axis,lines,span] of [['width',cols,rows.length],['height',rows,cols.length]]) {
    let run = 0, longest = 0;
    for (const count of lines) {
      run = count >= span * .95 ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    if (longest >= lines.length * .06)
      return [{check:'backdrop',detail:`Persistent white band across ${Math.round(longest / lines.length * 100)}% of viewport ${axis} after load`}];
  }
  return [];
}

export function crop(png,rect,pad=12){
  const x=Math.max(0,Math.floor(rect.x-pad)),y=Math.max(0,Math.floor(rect.y-pad)),w=Math.max(1,Math.min(png.width-x,Math.ceil(rect.width+pad*2))),h=Math.max(1,Math.min(png.height-y,Math.ceil(rect.height+pad*2)));
  const out=new PNG({width:w,height:h});PNG.bitblt(png,out,x,y,w,h,0,0);return PNG.sync.write(out).toString('base64');
}
const median=list=>[...list].sort((a,b)=>a-b)[Math.floor((list.length-1)/2)];
export const slowFindings=(scenario,on,off,{minAdded=600,ratio=2}={})=>{
  if(on.length<2||off.length<2)return[];
  const a=median(on),b=median(off);
  if(Math.min(...on)<=Math.max(...off)||a<b*ratio||a-b<minAdded)return[];
  return[{check:`slow ${scenario}`,detail:`${Math.round(a)} ms of main-thread work with OLED Night, ${Math.round(b)} ms without (median of ${on.length} runs)`}];
};

// A picture keeps its real colors on an inverted page. Black ink on nothing is
// flipped with the page, and a backdrop behind text is darkened on purpose, so
// a flipped picture counts only when it was colorful or had many tones.
export function pictureFindings(onPng,onRect,offPng,offRect,turn){
  const inset=r=>({x:r.x+r.width*.12,y:r.y+r.height*.12,width:r.width*.76,height:r.height*.76}),on=pixels(onPng,inset(onRect)),off=pixels(offPng,inset(offRect));
  const count=Math.min(on.length,off.length);if(count<100||turn==='deep')return[];
  let changed=0,colorful=0;const tones=new Map();
  for(let i=0;i<count;i++){if(distance(on[i],off[i])>60)changed++;if(chroma(off[i])>.25)colorful++;const k=key(off[i]);tones.set(k,(tones.get(k)||0)+1)}
  const usual=[...tones.values()].sort((a,b)=>b-a).slice(0,6).reduce((a,b)=>a+b,0)/count,share=changed/count;
  if(share<.08||colorful/count<.12&&usual>.55)return[];
  return[{check:'picture',detail:`${Math.round(share*100)}% of its pixels changed color`}];
}

// A colored button keeps its color.
export function tintedButtonFindings(onPng,onRect,offPng,offRect){
  const on=mode(pixels(onPng,onRect))?.c,off=mode(pixels(offPng,offRect))?.c;
  if(!on||!off||chroma(off)<.3||luminance(off)>.75||distance(on,off)<=45)return[];
  return[{check:'button-color',detail:`${fmt(off)} became ${fmt(on)}`}];
}
