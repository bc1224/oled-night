const assert=require('node:assert/strict');
const m=require('../theme/manifest.json');
const c=m.theme.colors;
const lum=a=>a.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
for(const [fg,bg] of [['toolbar_text','toolbar'],['tab_text','toolbar'],['tab_background_text','frame'],['bookmark_text','toolbar'],['omnibox_text','omnibox_background'],['ntp_text','ntp_background'],['ntp_link','ntp_background']]) assert.ok((lum(c[fg])+.05)/(lum(c[bg])+.05)>=4.5,fg);
assert.ok(!m.permissions && !m.background && !m.content_scripts);
assert.deepEqual([c.toolbar,c.frame,c.frame_inactive],[[0,0,0],[0,0,0],[0,0,0]],'toolbar and tab strip stay true black');
for(const k of ['background_tab','background_tab_inactive']){assert.ok((lum(c[k])+.05)/(lum(c.toolbar)+.05)>=1.3,`${k} separates inactive tabs from the black active tab`);assert.ok((lum(c.tab_background_text)+.05)/(lum(c[k])+.05)>=10,`inactive tab titles stay bright on ${k}`);}
const supported=new Set(['frame','frame_inactive','toolbar','toolbar_text','toolbar_button_icon','tab_text','tab_background_text','bookmark_text','omnibox_background','omnibox_text','button_background','ntp_background','ntp_text','ntp_link','background_tab','background_tab_inactive']);
for(const key of Object.keys(c)) assert.ok(supported.has(key),`unsupported theme color: ${key}`);
console.log('theme: 7 text pair contrast checks and script-free manifest passed');
