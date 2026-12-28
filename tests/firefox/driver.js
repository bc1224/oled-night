(async () => {
  const checks = [];
  const check = (name, ok, detail) => checks.push({name, ok: !!ok, detail});
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let tab;
  const open = async file => {
    if (tab) await browser.tabs.remove(tab.id);
    tab = await browser.tabs.create({url: `${TEST_ORIGIN}/${file}`});
    await wait(2000);
  };
  const inspect = async func => (await browser.scripting.executeScript({target:{tabId:tab.id},func}))[0].result;
  try {
    await browser.storage.sync.clear();
    await browser.storage.sync.set({extensionEnabled:false});
    await open('youtube-music.html');
    // Match the Chrome fixture's isolated-world native-safe-mode test seam.
    await inspect(()=>{globalThis.OledNightColors.usesNativeSafeMode=()=>true;});
    await browser.storage.sync.set({extensionEnabled:true});await wait(350);
    check('YouTube Music canvas stays black without obscuring loaded artwork',await inspect(()=>{
      const img=document.querySelector('img'),overlay=document.querySelector('ytmusic-item-thumbnail-overlay-renderer > #content');
      return document.documentElement.hasAttribute('data-oled-night-youtube')&&
        getComputedStyle(document.querySelector('ytmusic-app-layout > #content')).backgroundColor==='rgb(0, 0, 0)'&&
        getComputedStyle(overlay).backgroundColor==='rgba(0, 0, 0, 0)'&&img.complete&&img.naturalWidth===480&&getComputedStyle(img).filter==='none';
    }));
    check('YouTube Music token surfaces are OLED black and menus stay raised',await inspect(()=>{
      const bg=s=>getComputedStyle(document.querySelector(s)).backgroundColor;
      return ['#nav-bar-background','#guide-wrapper','ytmusic-player-page','ytmusic-player-bar'].every(s=>bg(s)==='rgb(0, 0, 0)')&&bg('ytmusic-menu-popup-renderer')==='rgb(33, 33, 33)';
    }));
    check('YouTube Music delayed thumbnail overlays remain transparent',await inspect(()=>{
      const item=document.querySelector('ytmusic-two-row-item-renderer').cloneNode(true);
      item.querySelector('#artwork').removeAttribute('id');document.getElementById('items').append(item);
      return [...document.querySelectorAll('ytmusic-item-thumbnail-overlay-renderer > #content')].every(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)');
    }));
    await browser.storage.sync.set({extensionEnabled:false});await wait(250);
    check('YouTube Music pause restores native canvas and artwork',await inspect(()=>
      !document.documentElement.hasAttribute('data-oled-night-youtube')&&getComputedStyle(document.querySelector('ytmusic-app-layout > #content')).backgroundColor==='rgb(19, 19, 19)'&&getComputedStyle(document.querySelector('ytmusic-item-thumbnail-overlay-renderer > #content')).backgroundColor==='rgba(0, 0, 0, 0)'));
    await browser.storage.sync.clear();
    for(const mode of ['auto','recolor']){
      await browser.storage.sync.set({extensionEnabled:true,globalEnabled:true,siteRules:{'127.0.0.1':mode}});
      await open('google-sheets-colors.html');
      const palette=await inspect(colorPaletteScenario);
      check(`Google palette: ${mode} preserves exact static and updated colors with working dark menu`,palette.ok,JSON.stringify(palette));
    }
    await browser.storage.sync.set({extensionEnabled:false});await wait(350);
    check('Google palette: disabling restores authored menu and sample colors',await inspect(colorPaletteRestored));
    await browser.storage.sync.clear();
    await open('interaction-layout.html');
    check('large layout becomes black while bordered cards keep their border', await inspect(() => {
      const css=id=>getComputedStyle(document.getElementById(id));
      return css('largeLayout').backgroundColor==='rgb(0, 0, 0)' && parseFloat(css('raisedCard').backgroundColor.match(/[\d.]+/)[0]) < 40 && css('raisedCard').borderTopStyle==='solid';
    }));
    check('external UI assets gain contrast without filtering ordinary images',await inspect(()=>{
      const css=id=>getComputedStyle(document.getElementById(id)).filter;
      return ['businessBell','businessMenu'].every(id=>css(id).includes('invert(1)')) && ['genericIcon','genericSprite'].every(id=>css(id).includes('drop-shadow')) && css('contentPhoto')==='none';
    }));
    check('dropdown interaction avoids disabling the large ancestor subtree',await inspect(async()=>{
      let switches=0;const large=document.getElementById('largeLayout');
      const observer=new MutationObserver(records=>{switches+=records.length});
      observer.observe(large,{attributes:true,attributeFilter:['data-oled-night-measure','data-oled-night-noanim']});
      document.getElementById('trigger').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
      await new Promise(r=>setTimeout(r,400));observer.disconnect();
      return switches===0 && getComputedStyle(document.getElementById('menu')).backgroundColor!=='rgb(255, 255, 255)';
    }));
    await open('media-navigation.html');
    check('following full-bleed media retains authored text and native logo',await inspect(()=>{
      const css=id=>getComputedStyle(document.getElementById(id));
      return css('heroInk').color==='rgb(17, 17, 17)' && css('heroSub').color==='rgb(17, 17, 17)' && css('heroLogo').filter==='none' && css('darkHeroInk').color==='rgb(255, 255, 255)' && css('solidInk').color!=='rgb(17, 17, 17)' && css('captionInk').color!=='rgb(17, 17, 17)';
    }));
    await inspect(()=>document.getElementById('lateMedia').classList.add('ready'));await wait(300);
    check('late media repairs inherited native ink',await inspect(()=>getComputedStyle(document.getElementById('lateInk')).color==='rgb(29, 29, 31)'));
    check('navigation opens black without canceling its height animation',await inspect(async()=>{
      const nav=document.getElementById('nav'),fly=document.getElementById('flyout'),frames=[],until=performance.now()+450;
      const closed=getComputedStyle(nav).backgroundColor;document.getElementById('trigger').click();
      while(performance.now()<until){await new Promise(requestAnimationFrame);frames.push({bg:getComputedStyle(fly).backgroundColor,h:fly.getBoundingClientRect().height})}
      return closed==='rgb(0, 0, 0)' && frames.every(f=>f.bg==='rgb(0, 0, 0)') && frames.some(f=>f.h>0&&f.h<239) && frames.at(-1).h>239 && !document.querySelector('[data-oled-night-motion]');
    }));
    await open('shadow-stability.html');
    check('dark comment controls remain black through large ancestor updates',await inspect(async()=>{
      const thread=document.getElementById('thread'),root=document.getElementById('controls').shadowRoot,items=['votes','search','sort'].map(id=>root.getElementById(id));
      for(let cycle=0;cycle<6;cycle++){thread.classList.toggle('hydrated');for(let frame=0;frame<4;frame++){await new Promise(requestAnimationFrame);if(items.some(e=>getComputedStyle(e).backgroundColor!=='rgb(0, 0, 0)'))return false}}
      return true;
    }));
    await open('shadow-hover.html');
    check('focus between nested shadow navigation links stays dark and readable',await inspect(async()=>{
      const root=document.getElementById('header').shadowRoot.getElementById('links').shadowRoot;
      for(const id of ['first','second','third']){
        const e=root.getElementById(id);e.focus();await new Promise(r=>setTimeout(r,100));
        const s=getComputedStyle(e);
        if(!e.matches(':focus')||parseFloat(s.backgroundColor.match(/[\d.]+/)[0])>40||parseFloat(s.color.match(/[\d.]+/)[0])<140)return false;
      }
      return true;
    }));
    await browser.storage.sync.set({extensionEnabled:false});await wait(250);
    check('disable restores native shadow focus colors',await inspect(()=>{
      const e=document.getElementById('header').shadowRoot.getElementById('links').shadowRoot.getElementById('second');e.focus();return getComputedStyle(e).backgroundColor==='rgb(227, 241, 255)';
    }));
    await browser.storage.sync.set({extensionEnabled:true});await wait(250);
    check('reenable restores shadow focus handling',await inspect(async()=>{
      const e=document.getElementById('header').shadowRoot.getElementById('links').shadowRoot.getElementById('first');e.focus();await new Promise(r=>setTimeout(r,100));return parseFloat(getComputedStyle(e).backgroundColor.match(/[\d.]+/)[0])<40;
    }));
    await open('state-surfaces.html');
    check('keyboard focus inside a row recolors sibling cells together',await inspect(async()=>{
      document.getElementById('nested').focus();await new Promise(r=>setTimeout(r,160));
      return [...document.getElementById('row').children].every(e=>parseFloat(getComputedStyle(e).backgroundColor.match(/[\d.]+/)[0])<40);
    }));
    await open('state-surfaces.html?dark');
    check('bright focused cells on native dark pages receive dark surfaces and light ink',await inspect(async()=>{
      document.getElementById('nested').focus();await new Promise(r=>setTimeout(r,160));
      return [...document.getElementById('row').children].every(e=>{const s=getComputedStyle(e);return parseFloat(s.backgroundColor.match(/[\d.]+/)[0])<40&&parseFloat(s.color.match(/[\d.]+/)[0])>180});
    }));
    await open('dark-card-artwork.html');
    check('white artwork on a dark card stays light; light-card panel darkens', await inspect(() => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const fill = id => getComputedStyle(document.getElementById(id)).fill;
      return lum(fill('moonPath')) > .6 && lum(fill('star')) > .6 && lum(fill('cloudPanel')) < .05;
    }));
    await open('consent-banner.html');
    check('consent button text beats chained-ID important colors', await inspect(() => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const css = id => getComputedStyle(document.getElementById(id));
      const ratio = (a,b) => {const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
      const banner = css('cb-banner').backgroundColor;
      return ratio(css('cb-settings').color, banner) >= 4.5 && ratio(css('cb-text').color, banner) >= 4.5;
    }));
    await open('pattern-generated-backdrop.html');
    check('large light generated panels darken without losing small markers', await inspect(() => {
      const channel = (tag, pseudo) => parseInt(getComputedStyle(document.querySelector(tag), pseudo).backgroundColor.match(/\d+/)[0]);
      return channel('article', '::before') < 15 && channel('article', '::after') < 15 &&
        channel('header', '::before') === 255 && channel('aside', '::after') === 255 &&
        channel('header') === 0 && channel('h2') === 0 && getComputedStyle(document.querySelector('i')).boxShadow.includes('160, 160, 168');
    }));
    await open('pattern-render-feedback.html');
    await inspect(() => document.querySelector('button').click());
    await wait(450);
    check('a style-owning component stays dark without endless repairs', await inspect(() => {
      const row = document.querySelector('article');
      const count = Number(row.dataset.conflicts);
      return count > 0 && count < 10 && row.style.transform === 'translateY(2px)' &&
        parseInt(getComputedStyle(row).backgroundColor.match(/\d+/)[0]) < 30 &&
        parseInt(getComputedStyle(row).color.match(/\d+/)[0]) > 180;
    }));
    await open('media-underlay-decor.html');
    await inspect(() => {
      const layer = document.getElementById('photoTitle').parentElement.previousElementSibling;
      layer.style.transition = 'opacity 450ms linear';
      getComputedStyle(layer).opacity;
      layer.style.opacity = '0';
    });
    await wait(900);
    check('text over a fading picture follows the final backdrop', await inspect(() =>
      parseInt(getComputedStyle(document.getElementById('photoTitle')).color.match(/\d+/)[0]) > 100));
    await open('pattern-clipped-sprites.html');
    check('clipped sprites use a local ink filter only on transparent icon cells', await inspect(() => {
      const filter = id => getComputedStyle(document.getElementById(id)).filter;
      return filter('add').includes('oled-night-sprite-ink') && filter('authored') === 'grayscale(1)' &&
        filter('wide') === 'none' && filter('light') === 'none';
    }));
    await open('logo-tiles.html');
    check('compact background-image logo keeps its light plate', await inspect(() => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const bg = id => getComputedStyle(document.getElementById(id)).backgroundColor;
      return lum(bg('logoTile')) > .6 && lum(bg('plainTile')) < .05;
    }));
    await open('pattern-wrapped-wordmark.html');
    const marks = await inspect(() => Object.fromEntries(['wide', 'compact', 'encoded', 'linked', 'banner', 'merchandise'].map(id =>
      [id, getComputedStyle(document.getElementById(id)).filter])));
    check('wrapped wordmarks receive ink correction without filtering wide illustrations or products',
      ['wide', 'compact', 'encoded', 'linked'].every(id => marks[id].includes('oled-night-logo-ink')) &&
      ['banner', 'merchandise'].every(id => marks[id] === 'none'), JSON.stringify(marks));
    await open('pattern-toolbar-ink.html');
    const icons = await inspect(() => {
      const css = id => getComputedStyle(document.getElementById(id));
      return {tint:css('tint').filter, lit:css('lit').filter, mask:css('cutout').backgroundColor,
        row:getComputedStyle(document.querySelector('#row path')).fill};
    });
    check('toolbar preserves the original tint before correcting the dark pixels and skips white glyphs',
      icons.tint.startsWith('invert(') && icons.tint.includes('oled-night-sprite-ink') && icons.lit === 'invert(1)', JSON.stringify(icons));
    check('image masks and repeated paths gain light ink', [icons.mask,icons.row].every(c => Number(c.match(/\d+/)?.[0]) > 160), JSON.stringify(icons));
    await open('brand-wall.html');
    const wall = await inspect(() => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const el = id => document.getElementById(id), flipped = id => el(id).hasAttribute('data-oled-night-logo') && /invert/.test(getComputedStyle(el(id)).filter);
      return {wall: ['wallSparse', 'wallDense', 'wrappedLogo'].every(flipped), kept: ['colorWall', 'cutout', 'lonely', 'glyph'].every(id => getComputedStyle(el(id)).filter === 'none'),
        home: lum(getComputedStyle(el('homePath')).fill), art: Math.max(lum(getComputedStyle(el('artPath')).fill), lum(getComputedStyle(el('anchorPath')).fill))};
    });
    check('dark brand SVGs in a logo wall are flipped light', wall.wall && wall.kept, JSON.stringify(wall));
    check('a wordmark alone in the home link is lightened', wall.home > .4 && wall.art < .05, JSON.stringify(wall));
    await open('svg-mask-avatar.html');
    const mask = await inspect(() => {
      const fill = id => getComputedStyle(document.getElementById(id)).fill;
      return {big: fill('bigMaskCircle'), small: fill('smallMaskCircle'), hole: fill('smallMaskHole'), art: fill('paleArtCircle')};
    });
    check('SVG mask shapes keep their authored paint; pale artwork outside a mask is darkened',
      mask.big === 'rgb(255, 255, 255)' && mask.small === 'rgb(255, 255, 255)' && mask.hole === 'rgb(0, 0, 0)' && mask.art !== 'rgb(240, 242, 245)', JSON.stringify(mask));
    await open('growing-frame.html');await wait(1200);
    check('collapsed consent frame is themed after it grows', await inspect(() => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const d = document.getElementById('consent').contentDocument;
      const bg = lum(getComputedStyle(d.getElementById('dialog')).backgroundColor), fg = lum(getComputedStyle(d.getElementById('body')).color);
      return bg < .05 && (fg + .05) / (bg + .05) >= 4.5;
    }));
    await open('promo-message-frame.html');await wait(1200);
    check('short payment message frame text is readable and a 1px frame is left alone', await inspect(() => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
      const d = document.getElementById('promo').contentDocument, page = getComputedStyle(document.body).backgroundColor;
      const pixel = document.getElementById('pixel').contentDocument.documentElement.hasAttribute('data-oled-night-root');
      return ratio(getComputedStyle(d.getElementById('line')).color, page) >= 4.5 && ratio(getComputedStyle(d.getElementById('plans')).color, page) >= 4.5 && !pixel;
    }));
    await open('nested-theme-attribute.html');
    check('section switched light by a wrapper attribute never flashes white', await inspect(() => new Promise(done => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const wrap = document.getElementById('wrap'), panel = document.getElementById('panel');
      let light = false; wrap.removeAttribute('data-demo-dark');
      const start = performance.now();
      const tick = () => {
        for (const node of [wrap, panel]) { const bg = getComputedStyle(node).backgroundColor; if (bg !== 'rgba(0, 0, 0, 0)' && lum(bg) >= .05) light = true; }
        if (performance.now() - start < 1200) requestAnimationFrame(tick); else done(!light && lum(getComputedStyle(panel).backgroundColor) < .05);
      };
      requestAnimationFrame(tick);
    })));
    await open('nested-theme-large.html');
    check('large wrapper switching its theme during a scroll: no white section', await inspect(async () => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const wrap = document.getElementById('wrap'), panel = document.getElementById('panel');
      const frame = () => new Promise(r => requestAnimationFrame(r)), wait = ms => new Promise(r => setTimeout(r, ms));
      wrap.setAttribute('data-demo-dark', ''); await wait(400);
      const top = panel.getBoundingClientRect().top + scrollY;
      scrollTo(0, top - innerHeight * 1.2); await wait(600);
      wrap.removeAttribute('data-demo-dark'); await frame(); await frame();
      scrollTo(0, top);
      let light = false; const start = performance.now();
      while (performance.now() - start < 1200) { await frame(); const bg = getComputedStyle(panel).backgroundColor; if (bg !== 'rgba(0, 0, 0, 0)' && lum(bg) >= .05) light = true; }
      return !light;
    }));
    await open('indicators.html');
    check('ratings, generic bars, generated progress and vertical data remain visible', await inspect(() => {
      const lum = value => {const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const css=(id,pseudo)=>getComputedStyle(document.getElementById(id),pseudo).backgroundColor;
      return [['fill','track'],['generic-fill','generic-track'],['vertical-fill','vertical-track'],['pseudo','pseudo','::before']].every(([fill,track,pseudo])=>{const a=lum(css(fill,pseudo)),b=lum(css(track));return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=3});
    }));
    check('chart marks and labels visible; zero values and native controls preserved',await inspect(()=>{
      const css=id=>getComputedStyle(document.getElementById(id));
      return parseFloat(css('svg-bar').fill.match(/[\d.]+/)[0])>180 && parseFloat(css('svg-line').stroke.match(/[\d.]+/)[0])>180 && parseFloat(css('chart-label').fill.match(/[\d.]+/)[0])>180 && document.getElementById('zero').getBoundingClientRect().width===0 && document.getElementById('native').value===40;
    }));
    const graphicsReport=await browser.tabs.sendMessage(tab.id,{type:'oled-night-report'});
    check('diagnostics cover non-text data graphics',Array.isArray(graphicsReport.lowContrastGraphics) && graphicsReport.lowContrastGraphics.length===0,JSON.stringify(graphicsReport.lowContrastGraphics));
    await inspect(()=>document.getElementById('fill').style.width='70%');await wait(300);
    check('dynamic bar widths keep visible fill',await inspect(()=>document.getElementById('fill').getBoundingClientRect().width===210 && parseFloat(getComputedStyle(document.getElementById('fill')).backgroundColor.match(/[\d.]+/)[0])>180));
    await browser.storage.sync.set({extensionEnabled:false});
    await open('youtube.html');
    // Test-only host selection; exercise the real content-script safe mode.
    await inspect(() => { globalThis.OledNightColors.usesNativeSafeMode = () => true; });
    await browser.storage.sync.set({extensionEnabled:true}); await wait(300);
    check('YouTube automatic mode darkens light header and renamed text', await inspect(() => {
      const css = id => getComputedStyle(document.getElementById(id));
      return document.documentElement.hasAttribute('data-oled-night-youtube') && !document.documentElement.hasAttribute('dark') && css('background').backgroundColor === 'rgb(0, 0, 0)' && parseFloat(css('title').color.match(/[\d.]+/)[0]) > 180;
    }));
    check('YouTube theater mode preserves media and comments', await inspect(() => {
      document.getElementById('watch').setAttribute('theater','');
      const css = id => getComputedStyle(document.getElementById(id));
      return css('player-container').height === '300px' && css('player').filter === 'none' && css('player').backgroundColor === 'rgb(10, 90, 180)' && parseFloat(css('comments').color.match(/[\d.]+/)[0]) > 180 && !document.querySelector('[data-oled-night]');
    }));
    check('YouTube search button retains visible native dark paint',await inspect(()=>{const c=getComputedStyle(document.getElementById('search-submit'));return c.backgroundColor==='rgb(39, 39, 39)' && parseFloat(c.color.match(/[\d.]+/)[0])>180}));
    check('YouTube inline descriptions and neutral animation paint contrast with their panels',await inspect(()=>{
      const lum=value=>{const c=value.match(/[\d.]+/g).slice(0,3).map(x=>{const v=+x/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return c[0]*.2126+c[1]*.7152+c[2]*.0722};
      const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
      const css=id=>getComputedStyle(document.getElementById(id));document.getElementById('description-details').open=true;
      return ['snippet','description-text'].every(id=>ratio(css(id).color,css('description').backgroundColor)>=4.5) && ratio(css('like-paint').fill,css('like').backgroundColor)>=3;
    }));
    check('YouTube links, colored text, highlighted ink and animation masks are preserved',await inspect(()=>{
      const css=id=>getComputedStyle(document.getElementById(id));return css('timestamp').color==='rgb(62, 166, 255)' && css('colored-text').color==='rgb(220, 80, 120)' && css('highlighted-text').color==='rgb(19, 19, 19)' && css('nested-highlight').color==='rgb(19, 19, 19)' && css('mask-paint').fill==='rgb(0, 0, 0)' && css('like-accent').fill==='rgb(26, 115, 232)';
    }));
    await inspect(()=>{document.getElementById('description-text').style.color='rgb(15,15,15)';document.getElementById('like').setAttribute('aria-pressed','true')});
    check('YouTube hydrated text remains light while pressed icon remains dark',await inspect(()=>{
      const css=id=>getComputedStyle(document.getElementById(id));return parseFloat(css('description-text').color.match(/[\d.]+/)[0])>180 && css('like-paint').fill==='rgb(0, 0, 0)';
    }));
    await queueCommand('toggle-extension'); await wait(300);
    check('YouTube master shortcut restores native light theme', await inspect(() => getComputedStyle(document.getElementById('background')).backgroundColor === 'rgb(255, 255, 255)' && !document.getElementById('oled-night-youtube-sheet')));
    await queueCommand('toggle-extension'); await wait(300);
    check('YouTube master shortcut reapplies palette', await inspect(() => getComputedStyle(document.getElementById('background')).backgroundColor === 'rgb(0, 0, 0)'));
    await open('light.html');
    check('light page becomes black', await inspect(() => getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)'));
    const state = await browser.tabs.sendMessage(tab.id, {type:'oled-night-status'});
    check('content message status', state.active && state.mode === 'oled');
    check('text emphasis preserved', await inspect(() => {
      const values = ['primary','secondary','muted'].map(id => parseFloat(getComputedStyle(document.getElementById(id)).color.match(/[\d.]+/)[0]));
      return values[0]>values[1] && values[1]>values[2];
    }));
    check('embedded frame darkened', await inspect(() => getComputedStyle(document.getElementById('frame').contentDocument.body).backgroundColor === 'rgb(0, 0, 0)'));
    await browser.storage.sync.set({siteRules:{'127.0.0.1':'recolor'}});
    await queueCommand('toggle-extension'); await wait(500);
    check('master shortcut disables forced site and embedded frame', await inspect(() =>
      !document.documentElement.hasAttribute('data-oled-night-root') &&
      !document.getElementById('frame').contentDocument.documentElement.hasAttribute('data-oled-night-root')));
    await queueCommand('toggle-extension'); await wait(500);
    check('master shortcut restores saved forced site', (await browser.tabs.sendMessage(tab.id,{type:'oled-night-status'})).active && (await browser.storage.sync.get('siteRules')).siteRules['127.0.0.1'] === 'recolor');
    await browser.storage.sync.clear(); await wait(400);
    await browser.storage.sync.set({globalEnabled:false}); await wait(400);
    check('global off restores page', await inspect(() => !document.documentElement.hasAttribute('data-oled-night-root')));
    await browser.storage.sync.set({globalEnabled:true}); await wait(400);
    check('global on reapplies', (await browser.tabs.sendMessage(tab.id,{type:'oled-night-status'})).active);
    await browser.storage.sync.set({siteRules:{'127.0.0.1':'off'}}); await wait(400);
    check('per-site off', !(await browser.tabs.sendMessage(tab.id,{type:'oled-night-status'})).active);
    await browser.storage.sync.clear();
    await open('dark.html');
    check('dark page retains cards', await inspect(() => getComputedStyle(document.getElementById('card')).backgroundColor === 'rgb(43, 45, 49)'));
    await open('explicit-light.html');
    check('late explicit light theme keeps product text readable', await inspect(() =>
      parseFloat(getComputedStyle(document.getElementById('title')).color.match(/[\d.]+/)[0]) > 180 &&
      getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)'));
    await open('dark-dropdowns.html');
    check('dark dropdown native options and group have dark surfaces', await inspect(() => ['first','group','second'].every(id => parseFloat(getComputedStyle(document.getElementById(id)).backgroundColor.match(/[\d.]+/)[0]) < 60)));
    check('dark dropdown custom listbox has light text on dark surface', await inspect(() => {
      const list=getComputedStyle(document.getElementById('list')), option=getComputedStyle(document.getElementById('customOption'));
      return parseFloat(list.backgroundColor.match(/[\d.]+/)[0]) < 60 && parseFloat(option.color.match(/[\d.]+/)[0]) > 180;
    }));
    await open('components.html');
    check('shadow root background darkened', await inspect(() => {
      const value = parseFloat(getComputedStyle(document.getElementById('grid').shadowRoot.querySelector('table')).backgroundColor.match(/[\d.]+/)[0]);
      return value < 40;
    }));
    check('replaced shadow stylesheets restore background and text together', await inspect(() => {
      const root = document.getElementById('replacing').shadowRoot;
      const card = getComputedStyle(root.getElementById('card'));
      const channel = parseFloat(card.backgroundColor.match(/[\d.]+/)[0]);
      return channel < 40 && parseFloat(card.color.match(/[\d.]+/)[0]) > 180 && root.adoptedStyleSheets.length === 2;
    }));
    check('small faded icon gains contrast on recolored surface', await inspect(() => {
      const icon = getComputedStyle(document.getElementById('fadedIcon'));
      return Number(icon.opacity) >= 0.6 && icon.filter.includes('drop-shadow');
    }));
    check('images unchanged', await inspect(() => getComputedStyle(document.getElementById('img')).filter === 'none'));
    await browser.storage.sync.set({openClosedShadows:true}); await wait(600);
    check('no page-world script registered', !(await browser.scripting.getRegisteredContentScripts()).length);
    await open('components.html');
    check('closed shadow opt-in works', await inspect(() => {
      const value = parseFloat(getComputedStyle(document.getElementById('closed').openOrClosedShadowRoot.querySelector('div')).backgroundColor.match(/[\d.]+/)[0]);
      return value < 40;
    }));
    check('closed root stays closed to the page', await inspect(() => document.getElementById('closed').wrappedJSObject.shadowRoot === null));
    check('Turnstile-style closed div untouched', await inspect(() => getComputedStyle(document.getElementById('turnstile').openOrClosedShadowRoot.querySelector('div')).backgroundColor === 'rgb(255, 255, 255)'));
    await browser.storage.sync.set({openClosedShadows:false}); await wait(400);
    await open('surfaces.html');
    check('raised card remains separate from true-black page', await inspect(() => {
      const style = getComputedStyle(document.getElementById('card')), card = parseFloat(style.backgroundColor.match(/[\d.]+/)[0]);
      return getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)' && card < 40 && (card > 8 || /rgba\(255, 255, 255, 0\.[1-9]/.test(style.boxShadow));
    }));
    check('authored container outline remains visible', await inspect(() => {
      const style = getComputedStyle(document.getElementById('outlined'));
      return style.outlineStyle === 'solid' && parseFloat(style.outlineColor.match(/[\d.]+/)[0]) > 120;
    }));
    check('transparent canvas frame preserves host backdrop', await inspect(() => {
      const frame = document.getElementById('transparentFrame').contentDocument;
      return frame.documentElement.hasAttribute('data-oled-night-transparent-frame') && getComputedStyle(frame.body).backgroundColor === 'rgba(0, 0, 0, 0)';
    }));
    await open('gmail.html');
    check('Gmail white reader and authored table become black', await inspect(() => {
      const dark = id => parseFloat(getComputedStyle(document.getElementById(id)).backgroundColor.match(/[\d.]+/)[0]) < 60;
      return dark('mailReader') && dark('mailTable') && dark('mailSuggestionOuter') && dark('mailSuggestions');
    }));
    check('Gmail system text and search results remain readable', await inspect(() => {
      const light = id => parseFloat(getComputedStyle(document.getElementById(id)).color.match(/[\d.]+/)[0]) > 140;
      return light('mailWindowText') && light('mailExplicitText') && light('suggestionText') && light('suggestionHint');
    }));
    check('Gmail ellipsis visible', await inspect(() => getComputedStyle(document.getElementById('ellipsis')).filter.includes('invert(1)')));
    check('Gmail native-dark shell leaves logo uninverted', await inspect(() => !getComputedStyle(document.getElementById('mailLogo')).filter.includes('invert')));
    check('Gmail ordinary remote image unchanged', await inspect(() => getComputedStyle(document.getElementById('mailPhoto')).filter === 'none'));
    await open('pattern-blended-photo.html');
    check('photo stays visible through the custom image wrapper', await inspect(() =>
      document.images[0].naturalWidth > 0 && getComputedStyle(document.querySelector('responsive-image')).mixBlendMode === 'normal'));
    await open('pattern-layered-actions.html');
    check('layered actions keep the light button face under dark labels', await inspect(() =>
      ['primary', 'alternate'].every(id => {
        const action = document.getElementById(id);
        const layer = getComputedStyle(action, id === 'primary' ? '::before' : '::after');
        return layer.backgroundColor === getComputedStyle(action).backgroundColor && parseInt(layer.backgroundColor.match(/\d+/)[0]) > 200;
      })));
    await open('pattern-floating-label.html');
    check('hidden placeholders remain transparent under floating labels', await inspect(() =>
      ['street', 'town'].every(id => getComputedStyle(document.getElementById(id), '::placeholder').webkitTextFillColor === 'rgba(0, 0, 0, 0)')));
    await open('pattern-late-slot.html');
    await wait(2200);
    check('late slot content turns dark when its component shows it', await inspect(() =>
      document.documentElement.hasAttribute('data-slotted') && ['face', 'card'].every(id =>
        getComputedStyle(document.getElementById(id)).backgroundColor.match(/\d+/g).slice(0, 3).every(value => +value < 40))));
    await open('pattern-chart-labels.html');
    check('chart label outlines go dark behind light labels', await inspect(() => ['label', 'namedLabel'].every(id => {
      const style = getComputedStyle(document.getElementById(id));
      return parseInt(style.fill.match(/\d+/)[0]) > 180 && parseInt(style.stroke.match(/\d+/)[0]) < 40;
    })));
    check('dark chart marks lift while the colored one keeps its color', await inspect(() =>
      ['ink', 'faded', 'forest'].every(id => Math.max(...getComputedStyle(document.getElementById(id)).fill.match(/\d+/g).slice(0, 3)) > 120) &&
      getComputedStyle(document.getElementById('blue')).fill === 'rgb(0, 137, 244)'));
    await open('pattern-small-marks.html');
    check('small marks stay visible and the current one stands out', await inspect(() => {
      const red = id => parseInt(getComputedStyle(document.getElementById(id)).backgroundColor.match(/\d+/)[0]);
      return red('photoNow') > 200 && red('navNow') > 180 && red('navOther') > 90 && red('navNow') > red('navOther') + 40;
    }));
    await open('pattern-covered-video.html');
    check('a pale blended sheet leaves the picture under it uncovered', await inspect(() =>
      [getComputedStyle(document.getElementById('sheet')), getComputedStyle(document.getElementById('after'), '::after')]
        .every(style => style.backgroundColor === 'rgba(0, 0, 0, 0)')));
    for (const theme of ['dark', 'light']) {
      await open('pattern-corner-covers.html?' + theme);
      const covers = await inspect(() => {
        const css = (id, pseudo) => getComputedStyle(document.getElementById(id), pseudo);
        return {border: css('borderCover').borderTopColor, shadow: css('shadowCover').boxShadow, block: css('blockCover').backgroundColor,
          fitted: css('fittedCover').backgroundColor, small: css('smallCover').backgroundColor,
          tail: css('tail', '::after').backgroundColor, edge: css('edge', '::after').borderTopColor};
      });
      check('corner covers match the black page (' + theme + ')', Object.values(covers).every(value => value.includes('rgb(0, 0, 0)')),
        JSON.stringify({...covers, mode: await inspect(() => document.documentElement.getAttribute('data-oled-night-mode'))}));
    }
    await open('pattern-inherited-marks.html');
    check('marks in inherited ink follow their lightened text', await inspect(() => {
      const css = (id, pseudo) => getComputedStyle(document.getElementById(id), pseudo);
      return css('cover').borderTopColor === 'rgb(0, 0, 0)' &&
        [css('flow', '::before').borderTopColor, css('tick', '::before').borderBottomColor, css('bar', '::after').backgroundColor, css('box').borderTopColor]
          .every(value => parseInt(value.match(/\d+/)[0]) > 180);
    }));
    await open('pattern-inset-choices.html');
    check('inset checkbox and radio marks differ from the empty choice', await inspect(() => {
      const [box, radio, empty] = Array.from(document.querySelectorAll('span'), node => getComputedStyle(node, '::before'));
      return box.backgroundColor === radio.backgroundColor && parseInt(radio.backgroundColor.match(/\d+/)[0]) > 180 &&
        radio.borderTopColor === 'rgb(0, 0, 0)' && empty.backgroundColor === 'rgba(0, 0, 0, 0)';
    }));
      await open('pattern-control-ink.html');
      check('nested switch has a light knob and a visible track', await inspect(() => {
        const red = id => parseInt(getComputedStyle(document.getElementById(id)).backgroundColor.match(/\d+/)[0]);
        return red('track') >= 90 && red('thumb') > 220;
      }));
      check('custom checkbox ticks stay light', await inspect(() =>
        [['first', '::after'], ['second', '::before']].every(([id, pseudo]) =>
          getComputedStyle(document.getElementById(id), pseudo).borderRightColor === 'rgb(245, 245, 245)')));
      await inspect(() => { getSelection().selectAllChildren(document.getElementById('copy')); return true; });
      await wait(200);
      check('selected passage and text field override an invisible highlight', await inspect(() =>
        ['copy', 'note'].every(id => {
          const style = getComputedStyle(document.getElementById(id), '::selection');
          return style.backgroundColor === 'rgb(23, 105, 201)' && style.color === 'rgb(255, 255, 255)';
        })));
    await open('shop.html');
    check('dark square app icon keeps its original colors', await inspect(() => {
      const icon = document.getElementById('darkAppIcon');
      return icon.complete && icon.naturalWidth === 128 && getComputedStyle(icon).filter === 'none' && !icon.hasAttribute('data-oled-night-logo');
    }));
    await open('apple-auth.html');
    check('Apple text-fill readable', await inspect(() => parseFloat(getComputedStyle(document.getElementById('password')).webkitTextFillColor.match(/[\d.]+/)[0]) > 180));
    check('Apple field inset black', await inspect(() => getComputedStyle(document.getElementById('email')).boxShadow.includes('rgb(0, 0, 0)')));
    await open('reddit-res.html');
    check('RES floater dark', await inspect(() => getComputedStyle(document.getElementById('floater')).backgroundColor === 'rgb(0, 0, 0)'));
    check('RES icon visible', await inspect(() => getComputedStyle(document.getElementById('RESAccountSwitcherIcon')).filter === 'invert(1)'));
    await open('ad-overlays.html');
    check('nested bright ad heading subtitle and link retain dark original ink', await inspect(() =>
      ['brightInk','brightSub','brightLink'].every(id => getComputedStyle(document.getElementById(id)).color === 'rgb(17, 17, 17)')));
    check('nested dark ad retains white text and link', await inspect(() =>
      ['darkInk','darkLink'].every(id => getComputedStyle(document.getElementById(id)).color === 'rgb(255, 255, 255)')));
    check('ad CTA arrows retain original light and dark ink', await inspect(() =>
      getComputedStyle(document.getElementById('brightArrow')).fill === 'rgb(17, 17, 17)' && getComputedStyle(document.getElementById('darkArrow')).fill === 'rgb(255, 255, 255)'));
    check('ad artwork stays unfiltered and captions and opaque panels recolor', await inspect(() =>
      ['brightArt','darkArt'].every(id => getComputedStyle(document.getElementById(id)).filter === 'none') &&
      ['captionInk','opaqueInk'].every(id => parseFloat(getComputedStyle(document.getElementById(id)).color.match(/[\d.]+/)[0]) > 180)));
    await inspect(() => document.getElementById('brightInk').style.color='#001e60'); await wait(250);
    check('hydrated ad ink retains new original color', await inspect(() => getComputedStyle(document.getElementById('brightInk')).color === 'rgb(0, 30, 96)'));
    await open('dropdowns.html');
    check('dropdown selected important background dark', await inspect(() => {
      const s=getComputedStyle(document.getElementById('promotion'));
      return s.backgroundColor !== 'rgb(229, 235, 238)' && parseFloat(s.backgroundColor.match(/[\d.]+/)[0]) < 60;
    }));
    await inspect(() => document.getElementById('dynamicOption').setAttribute('aria-selected','true')); await wait(400);
    check('dropdown aria-only change recolored', await inspect(() => {
      const e=document.getElementById('dynamicOption');
      return e.getAttribute('data-oled-night').includes('bg') && parseFloat(getComputedStyle(e).backgroundColor.match(/[\d.]+/)[0]) < 60;
    }));
    await inspect(() => document.getElementById('transparentLink').focus()); await wait(100);
    check('dropdown focus-within transparent ancestor darkened', await inspect(() => {
      const el=document.getElementById('transparentRow');
      return el.getAttribute('data-oled-night').includes('bg') && parseFloat(getComputedStyle(el).backgroundColor.match(/[\d.]+/)[0]) < 60;
    }));
    await inspect(() => document.getElementById('genericField').focus()); await wait(100);
    check('field focus background and explicit text-fill readable', await inspect(() => {
      const s=getComputedStyle(document.getElementById('genericField'));
      return parseFloat(s.backgroundColor.match(/[\d.]+/)[0]) < 60 && parseFloat(s.webkitTextFillColor.match(/[\d.]+/)[0]) > 180 && s.outlineStyle === 'solid';
    }));
    await inspect(() => { const e=document.getElementById('genericField'); e.setAttribute('style','width:100%'); e.removeAttribute('data-oled-night'); }); await wait(400);
    check('field recovers after framework replaces inline styles', await inspect(() => parseFloat(getComputedStyle(document.getElementById('genericField')).webkitTextFillColor.match(/[\d.]+/)[0]) > 180));
    check('Amazon sprites and border chevron readable', await inspect(() => getComputedStyle(document.getElementById('amazonArrow')).filter === 'brightness(0) invert(1)' && getComputedStyle(document.getElementById('amazonClose')).filter === 'brightness(0) invert(1)' && parseFloat(getComputedStyle(document.getElementById('amazonMore')).borderRightColor.match(/[\d.]+/)[0]) > 180));
    check('Amazon unrelated sprite untouched', await inspect(() => getComputedStyle(document.getElementById('amazonOther')).filter === 'none'));
    check('Amazon expanded header darkened',await inspect(()=>getComputedStyle(document.getElementById('amazonHeader')).backgroundColor!=='rgb(243, 243, 243)'));
    check('specific important highlighted row darkened', await inspect(() => getComputedStyle(document.getElementById('importantRow')).backgroundColor !== 'rgb(251, 235, 156)'));
    check('dropdown blur clears old focus highlight', await inspect(() => getComputedStyle(document.getElementById('transparentRow')).backgroundColor === 'rgba(0, 0, 0, 0)'));
    await inspect(() => document.getElementById('shadowInteraction').shadowRoot.querySelector('button').focus()); await wait(100);
    check('shadow focus state darkened', await inspect(() => {
      const el=document.getElementById('shadowInteraction').shadowRoot.querySelector('button');
      return el.getAttribute('data-oled-night').includes('bg') && parseFloat(getComputedStyle(el).backgroundColor.match(/[\d.]+/)[0]) < 60;
    }));
    await browser.storage.sync.set({globalEnabled:false}); await wait(400);
    check('Amazon off restores icons', await inspect(() => getComputedStyle(document.getElementById('amazonArrow')).filter === 'none' && getComputedStyle(document.getElementById('amazonMore')).borderRightColor === 'rgb(17, 17, 17)'));
    check('dropdown off restores selection', await inspect(() => getComputedStyle(document.getElementById('promotion')).backgroundColor === 'rgb(229, 235, 238)'));
    await inspect(() => document.getElementById('genericField').focus()); await wait(100);
    check('field off restores original text fill', await inspect(() => getComputedStyle(document.getElementById('genericField')).webkitTextFillColor === 'rgb(34, 34, 34)'));
    await browser.storage.sync.clear(); await wait(400);
    const report = await browser.tabs.sendMessage(tab.id,{type:'oled-night-report'});
    check('diagnostic report works', report.extension === 'OLED Night' && report.active);
    await open('report-fields.html');
    const fieldReport=await browser.tabs.sendMessage(tab.id,{type:'oled-night-report'});
    check('report catches field contrast without private contents',fieldReport.lowContrast.filter(e=>e.element.includes('private')).length===4 && !JSON.stringify(fieldReport).includes('SENTINEL') && !fieldReport.lowContrast.some(e=>e.element.includes('transparentIcon')));
    await open('contrast-floors.html');
    const amz = await inspect(() => {
      const rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
      const lum = s => { const [r, g, b] = rgb(s).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
      const stops = image => image.match(/rgba?\([^)]*\)/g) || [];
      const image = getComputedStyle(document.getElementById('amzInner')).backgroundImage, ink = getComputedStyle(document.getElementById('amzText')).color;
      const fade = stops(getComputedStyle(document.getElementById('amzDivider'), '::after').backgroundImage).filter(s => !/^rgba\(.*,\s*0\)$/.test(s));
      return {image, ink, worst: Math.min(...stops(image).map(s => ratio(s, ink))), count: stops(image).length, fade, fadeDark: fade.length >= 2 && fade.every(s => lum(s) < .05)};
    });
    check('prefixed -webkit- gradient button is mapped and its label reaches 4.5:1', amz.count >= 2 && amz.worst >= 4.5, JSON.stringify(amz));
    check('prefixed white divider fade is darkened', amz.fadeDark, JSON.stringify(amz.fade));
    await open('survey-frame.html');
    const survey = await inspect(() => ['cardFrame', 'clearFrame'].map(id => {
      const frame = document.getElementById(id), doc = frame.contentDocument;
      const opaque = v => !/rgba\(.*, 0\)$|transparent/.test(v);
      const own = getComputedStyle(doc.body).backgroundColor, root = getComputedStyle(doc.documentElement).backgroundColor;
      return {themed: doc.documentElement.hasAttribute('data-oled-night-mode'), ink: getComputedStyle(doc.getElementById('title')).color,
        backdrop: opaque(own) ? own : opaque(root) ? root : getComputedStyle(frame).backgroundColor, transparent: doc.documentElement.hasAttribute('data-oled-night-transparent-frame')};
    }));
    const lumOf = s => { const [r, g, b] = (s.match(/[\d.]+/g) || []).map(Number).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const contrast = (a, b) => { const [x, y] = [lumOf(a), lumOf(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
    check('text inside a white iframe card stays readable', survey[0].themed && contrast(survey[0].ink, survey[0].backdrop) >= 4.5, JSON.stringify(survey[0]));
    check('a frame with no background of its own stays transparent', survey[1].themed && survey[1].transparent && lumOf(survey[1].ink) > .5, JSON.stringify(survey[1]));
    // Light surface guard: light ink only where the paint behind it is proven dark.
    const probe = async targets => (await browser.scripting.executeScript({target:{tabId:tab.id}, func:lightSurfaceProbe, args:[targets]}))[0].result;
    await open('light-surface-guard.html');
    for (const result of await probe(['imageSetText', 'pseudoText', 'amzGuardText', 'matteText']))
      check(`light surface guard: ${result.target} reaches 4.5:1`, result.themed && result.ratio >= 4.5, JSON.stringify(result));
    for (const result of await probe(['brandOrange', 'brandPurple', 'brandTeal', 'brandRed', 'matteVividText']))
      check(`light surface guard: authored white label on ${result.target} stays light`, result.themed && lumOf(result.ink) > .5, JSON.stringify(result));
    await open('light-surface-frames.html');
    await inspect(() => document.getElementById('lateHost').classList.add('card'));
    await wait(700);
    const frames = await probe(['colorHost/title', 'gradientHost/title', 'wrappedHost/title', 'lateHost/title', 'clearHost/title']);
    for (const result of frames.slice(0, 4))
      check(`light surface guard: frame ${result.target} reaches 4.5:1`, result.themed && result.ratio >= 4.5, JSON.stringify(result));
    check('light surface guard: a frame over a dark page stays transparent with light ink',
      frames[4].themed && frames[4].transparentFrame && lumOf(frames[4].ink) > .5, JSON.stringify(frames[4]));
    await open('efficiency.html');
    const efficiency = await inspect(async () => {
 const wait = () => new Promise(r=>setTimeout(r,150));
 const p=document.getElementById('parent'), c=document.getElementById('child'), v=document.getElementById('variable');
 const dark = node => { const c=getComputedStyle(node); return c.backgroundColor.match(/[0-9.]+/g).slice(0,3).every(n=>+n<40) && +c.color.match(/[0-9.]+/)[0]>180; };
 const results={}; let batches=0;
 const watch=new MutationObserver(records=>{batches+=records.some(r=>r.oldValue===null)?1:0});
 watch.observe(p,{attributes:true,subtree:true,attributeOldValue:true,attributeFilter:['data-oled-night-measure','data-oled-night-measure-self']});
 p.style.transform='translateX(1px)'; await wait(); batches=0;
 for(let i=0;i<20;i++)p.style.transform='translateX('+i+'px)';
 await wait(); results.transformSkips=batches===0;
 batches=0; c.classList.add('changed');p.classList.add('changed');c.dispatchEvent(new Event('focusin',{bubbles:true,composed:true}));
 await wait();results.coalesced=batches===1;
 p.style.setProperty('--surface','#eee'); await wait();results.variableDark=dark(v);
 p.setAttribute('style','--surface:#ddd;background:white');await wait();results.resetInheritance=dark(v);
 const sheet=document.createElement('style');sheet.textContent='#late{background:#eee!important;color:#222}';document.head.append(sheet);await wait();results.lateSheet=dark(document.getElementById('late'));
 sheet.firstChild.data='#late{background:rgb(230,230,230)!important;color:#111}';await wait();results.editedSheet=dark(document.getElementById('late'));
 batches=0;await wait();results.noFeedback=batches===0;watch.disconnect();return results;
});
    for(const [name,ok] of Object.entries(efficiency)) check('efficiency: '+name,ok,JSON.stringify(efficiency));

    check('keyboard shortcut registered', (await browser.commands.getAll()).some(c => c.name === 'toggle-site' && c.shortcut));
    check('master keyboard shortcut registered', (await browser.commands.getAll()).some(c => c.name === 'toggle-extension' && c.shortcut));
    check('alternate site keyboard shortcut registered', (await browser.commands.getAll()).some(c => c.name === 'toggle-site-backup' && c.shortcut));
    check('alternate master keyboard shortcut registered', (await browser.commands.getAll()).some(c => c.name === 'toggle-extension-backup' && c.shortcut));
    await browser.storage.sync.clear(); await wait(400);
    await open('pattern-strict-style-csp.html');
    const cspRows=await inspect(()=>{const row=document.querySelector('.row'),lum=c=>{const v=(c.match(/[\d.]+/g)||[]).slice(0,3).map(n=>+n/255);return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2]};
      return {bg:getComputedStyle(row).backgroundColor,ink:getComputedStyle(row.firstElementChild).color,vars:/--oln-bg/.test(row.getAttribute('style')||''),blocked:getComputedStyle(document.querySelector('.row:last-child')).paddingTop,dark:lum(getComputedStyle(row).backgroundColor)<0.05,light:lum(getComputedStyle(row.firstElementChild).color)>0.5}});
    check('rows under a strict style CSP are still recolored inline',cspRows.vars&&cspRows.dark&&cspRows.light&&cspRows.blocked==='4px',JSON.stringify(cspRows));
    for (const page of ['options.html', 'popup.html']) {
      let resolveUI;
      const uiResult = new Promise(r => { resolveUI = r; });
      const listener = message => { if (message.type === 'firefox-ui-test') resolveUI(message.checks); };
      browser.runtime.onMessage.addListener(listener);
      const uiTab = await browser.tabs.create({url:browser.runtime.getURL(page)});
      const uiChecks = await Promise.race([uiResult, wait(10000).then(() => [{name:page+' timeout',ok:false}])]);
      checks.push(...uiChecks);
      browser.runtime.onMessage.removeListener(listener);
      await browser.tabs.remove(uiTab.id);
    }

  } catch (e) { check('test execution', false, String(e.stack || e)); }
  await fetch(`${TEST_ORIGIN}/result`, {method:'POST',body:JSON.stringify(checks)});
})();
