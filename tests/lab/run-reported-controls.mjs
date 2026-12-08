import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {launchChrome,wait} from './browser.mjs';
import {serveLab} from './server.mjs';
import {reportedControlsScenario,reportedControlsRestored} from './reported-controls-scenario.mjs';
import {paintedInkContrast,paintedSample} from './painted-contrast.mjs';
import {bookingSurfacesScenario,bookingSurfacesRestored} from './booking-surfaces-scenario.mjs';
import {componentReceipt} from './component-receipt.mjs';
import {sampleChatgptPixels} from './chatgpt-controls-paint.mjs';
import {retainedSurfacesScenario} from './retained-surfaces-scenario.mjs';
import {layeredSurfacesScenario,layeredSurfacesRestored} from './layered-surfaces-scenario.mjs';
import {logoContrastProbe,logoContrastPaint,logoContrastRestored} from './logo-contrast-scenario.mjs';
import {googleAnalyticsScenario,googleAnalyticsProbe,googleAnalyticsRestored} from './google-analytics-scenario.mjs';
import {googleAnalyticsPaint} from './google-analytics-paint.mjs';
import {appStoreIconsProbe,appStoreIconsRestored,appStoreIconsToggle} from './app-store-icons-scenario.mjs';
import {appStoreIconsPaint} from './app-store-icons-paint.mjs';
import {appleAdsControlsScenario,appleAdsControlsProbe,appleAdsControlsRestored} from './apple-ads-controls-scenario.mjs';
import {appleAdsControlsPaint} from './apple-ads-controls-paint.mjs';
import {googleDocsScenario,googleDocsProbe,googleDocsRestored} from './google-docs-scenario.mjs';
import {googleDocsPaint} from './google-docs-paint.mjs';
import {ringFieldsScenario,ringFieldsProbe,ringFieldsRestored} from './ring-fields-scenario.mjs';
import {ringFieldsPaint} from './ring-fields-paint.mjs';
import {layerUtilitiesScenario,layerUtilitiesRestored} from './layer-utilities-scenario.mjs';
import {financeControlsScenario} from './finance-controls-scenario.mjs';
import {vividBandScenario,vividBandRestored} from './vivid-band-scenario.mjs';
import {grayConsoleScenario,grayConsoleRestored} from './gray-console-scenario.mjs';
import {stretchedRadioScenario,stretchedRadioRestored} from './stretched-radio-scenario.mjs';
import {materialCheckboxScenario,materialCheckboxRestored} from './material-checkbox-scenario.mjs';
const root=resolve(import.meta.dirname,'../..'),output=join(root,'dist/reported-controls');mkdirSync(output,{recursive:true});
const server=await serveLab(join(root,'tests/e2e/site'));let browser;const checks=[];
try{
  browser=await launchChrome();const {id}=await browser.send('Extensions.loadUnpacked',{path:join(root,'dist/chrome')});
  const options=await browser.open(`chrome-extension://${id}/options.html`),page=await browser.open();
  await options.eval('chrome.storage.sync.set({extensionEnabled:true,globalEnabled:true,brightness:88,contrast:72,siteRules:{}})');
  for(const profile of ['robinhood','sofi','sofi-help']){
    await page.go(`${server.origin}/finance-controls.html?profile=${profile}`);
    checks.push(...await page.eval(`(${financeControlsScenario.toString()})()`));
  }
  for(const mode of ['auto','recolor']){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,globalEnabled:true,brightness:88,contrast:72,dimImages:false,siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(`${server.origin}/reported-controls.html${mode==='recolor'?'?light':''}`);await wait(700);
    const result=await page.eval(`(${reportedControlsScenario.toString()})()`);checks.push(...result.map(c=>({...c,name:mode+' / '+c.name})));
    await page.eval("document.getElementById('profile-card').scrollIntoView()");await wait(150);
    const profileShot=await page.screenshot();writeFileSync(join(output,mode+'-linkedin.png'),profileShot);
    const profilePoints=await page.eval("(()=>{const point=(id,x,y)=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.right-x,y:r.y+y}};return [point('profile-card',5,5),point('profile-heading',5,3),point('profile-more',2,2)]})()");
    const profilePixels=profilePoints.map(p=>paintedSample(profileShot,p.x,p.y));
    checks.push({name:mode+' / LinkedIn card, heading and more button have continuous actual pixels',ok:profilePixels.every(p=>p?.every((v,i)=>Math.abs(v-[27,31,35][i])<=2)),detail:JSON.stringify(profilePixels)});
    await page.eval('scrollTo(0,0)');await wait(150);
    const shot=await page.screenshot();writeFileSync(join(output,mode+'.png'),shot);
    const productBounds=await page.eval("(()=>{const r=document.getElementById('chatgpt-product').getBoundingClientRect();return {x:r.x,y:r.y}})()");
    const productMatte=paintedSample(shot,productBounds.x+4,productBounds.y+4),productJacket=paintedSample(shot,productBounds.x+40,productBounds.y+40);
    checks.push({name:mode+' / ChatGPT dark jacket and white photo matte retain original pixels',ok:productMatte?.every(v=>v>=250)&&productJacket?.every(v=>Math.abs(v-40)<=2),detail:JSON.stringify({productMatte,productJacket})});
    const likePaint=await page.eval("(()=>{const r=document.getElementById('song-like-icon').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,bg:getComputedStyle(document.getElementById('song-like')).backgroundColor.match(/[\\d.]+/g).slice(0,3).map(Number)}})()");
    const iconPaint=paintedSample(shot,likePaint.x,likePaint.y),inkLum=c=>c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const iconRatio=(Math.max(inkLum(iconPaint),inkLum(likePaint.bg))+.05)/(Math.min(inkLum(iconPaint),inkLum(likePaint.bg))+.05);
    checks.push({name:mode+' / Suno selected icon screenshot contrast',ok:iconRatio>=3,detail:JSON.stringify({iconPaint,bg:likePaint.bg,iconRatio})});
    const bounds=await page.eval("(()=>{const text=document.getElementById('promo-ink').getBoundingClientRect(),art=document.getElementById('yellow-art').getBoundingClientRect();return {text:{x:text.x,y:text.y,width:text.width,height:text.height},art:{x:art.x+20,y:art.y+art.height-20}}})()");
    const ink=paintedInkContrast(shot,bounds.text,[255,211,116]),art=paintedSample(shot,bounds.art.x,bounds.art.y);
    checks.push({name:mode+' / painted promotion preserves readable ink and original artwork',ok:ink.ok&&art?.every((v,i)=>Math.abs(v-[255,211,116][i])<=3),detail:JSON.stringify({ink,art})});
    await page.eval("document.getElementById('review-rating').scrollIntoView()");await wait(150);
    const controlsShot=await page.screenshot();writeFileSync(join(output,mode+'-stars-composer.png'),controlsShot);
    const controlPaint=await page.eval("(()=>{const point=(e,x,y)=>{const r=e.getBoundingClientRect();return {x:r.x+x,y:r.y+y}};return {stars:Array.from(document.querySelectorAll('#review-rating svg')).map(e=>point(e,10,10)),shell:point(document.getElementById('composer-shell'),30,15),footer:point(document.getElementById('composer-footer'),15,30)}})()");
    const starPixels=controlPaint.stars.map(p=>paintedSample(controlsShot,p.x,p.y));
    checks.push({name:mode+' / review rating screenshot shows three bright and two muted stars',ok:starPixels.length===5&&starPixels.slice(0,3).every(p=>p?.every(v=>v>=220))&&starPixels.slice(3).every(p=>p?.every(v=>Math.abs(v-148)<=2)),detail:JSON.stringify({starPixels})});
    const shellPixel=paintedSample(controlsShot,controlPaint.shell.x,controlPaint.shell.y),footerPixel=paintedSample(controlsShot,controlPaint.footer.x,controlPaint.footer.y);
    checks.push({name:mode+' / composer screenshot has matching gray shell and footer',ok:[shellPixel,footerPixel].every(p=>p?.every(v=>Math.abs(v-33)<=2)),detail:JSON.stringify({shellPixel,footerPixel})});
    await page.eval("document.getElementById('late-local').scrollIntoView({block:'center'})");await wait(150);
    const localPaint=await sampleChatgptPixels(page,['late-local']);
    checks.push({name:mode+' / late local symbol has readable actual pixels',ok:localPaint.icons.every(i=>i.ratio>=3),detail:JSON.stringify(localPaint)});
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push(...(await page.eval(`(${reportedControlsRestored.toString()})()`)).map(c=>({...c,name:mode+' / '+c.name})));
  }
  for(const mode of ['auto','recolor']){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/retained-surfaces.html'+(mode==='recolor'?'?light':''));await wait(700);
    checks.push(...(await page.eval(`(${retainedSurfacesScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+c.name})));
    await page.eval("document.getElementById('refresh-card').scrollIntoView()");await wait(150);
    const refreshShot=await page.screenshot();writeFileSync(join(output,mode+'-linkedin-refresh.png'),refreshShot);
    const refreshPoints=await page.eval("(()=>{const point=id=>{const r=document.getElementById(id).getBoundingClientRect(),inset=id==='refresh-card'?12:2;return {x:r.right-inset,y:r.y+inset}};return ['refresh-card','refresh-heading','refresh-more'].map(point)})()");
    const refreshPixels=refreshPoints.map(p=>paintedSample(refreshShot,p.x,p.y));
    checks.push({name:mode+' / LinkedIn title and more pixels match the native card after repeated refresh',ok:refreshPixels.every(p=>p?.every((v,i)=>Math.abs(v-[27,31,35][i])<=2)),detail:JSON.stringify(refreshPixels)});
    await page.go(server.origin+'/calendar-booking.html');await wait(700);
    checks.push(...(await page.eval(`(${bookingSurfacesScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+c.name})));
    const calendarShot=await page.screenshot();writeFileSync(join(output,mode+'-calendar.png'),calendarShot);
    const bookingPoints=await page.eval("(()=>{const slot=document.getElementById('booking-slot').getBoundingClientRect(),fade=document.getElementById('booking-description').getBoundingClientRect();return [{x:slot.x+2,y:slot.y+2},{x:fade.right-2,y:fade.bottom-1}]})()");
    const bookingPixels=bookingPoints.map(p=>paintedSample(calendarShot,p.x,p.y));
    checks.push({name:mode+' / Calendar slot canvas and description fade end are black actual pixels',ok:bookingPixels.every(p=>p?.every(v=>v<=2)),detail:JSON.stringify(bookingPixels)});
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push({...await page.eval(`(${bookingSurfacesRestored.toString()})()`),name:mode+' / Calendar disable restores authored surfaces'});
  }
  for(const mode of ['auto','recolor']){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/layered-surfaces.html');await wait(700);
    checks.push(...(await page.eval(`(${layeredSurfacesScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+c.name})));
    const studioShot=await page.screenshot();writeFileSync(join(output,mode+'-tiktok-studio.png'),studioShot);
    const points=await page.eval("(()=>{const rect=id=>document.getElementById(id).getBoundingClientRect(),shell=rect('studio-shell'),photo=rect('photo'),brand=rect('studio-brand'),hero=rect('hero'),pattern=rect('hero-pattern');return {shell:{x:shell.right-8,y:shell.bottom-8},photo:{x:photo.x+20,y:photo.y+20},brand:{x:brand.x+8,y:brand.y+14},ink:{x:brand.x+40,y:brand.y+14},hero:{x:hero.right-8,y:hero.bottom-8},pattern:{x:pattern.right-8,y:pattern.bottom-8}}})()");
    const sample=point=>paintedSample(studioShot,point.x,point.y),shellPixel=sample(points.shell),photoPixel=sample(points.photo),brandPixel=sample(points.brand),heroPixel=sample(points.hero),patternPixel=sample(points.pattern);
    checks.push({name:mode+' / TikTok Studio shell and repeating decoration paint dark while brand, media and photo overlays stay original',ok:shellPixel?.every(v=>v<40)&&photoPixel?.every((v,i)=>Math.abs(v-[255,204,102][i])<=2)&&brandPixel?.every((v,i)=>Math.abs(v-[37,244,238][i])<=2)&&heroPixel?.every(v=>v>230)&&patternPixel?.every(v=>v<60),detail:JSON.stringify({shellPixel,photoPixel,brandPixel,heroPixel,patternPixel})});
    checks.push({name:mode+' / TikTok Studio dark wordmark pixels become readable without a halo',ok:sample(points.ink)?.every(v=>v>=140&&v<=235),detail:JSON.stringify(sample(points.ink))});
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push({...await page.eval(`(${layeredSurfacesRestored.toString()})()`),name:mode+' / TikTok Studio disable restores authored layers'});
  }
  await options.eval("chrome.storage.sync.set({extensionEnabled:true,siteRules:{'127.0.0.1':'auto'}})");await wait(450);
  await page.go(server.origin+'/logo-contrast.html');await wait(700);
  const logoProbe=await page.eval(`(${logoContrastProbe.toString()})()`),logoShot=await page.screenshot();
  writeFileSync(join(output,'logo-contrast.png'),logoShot);checks.push(...logoContrastPaint(logoShot,logoProbe));
  await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
  checks.push(await page.eval(`(${logoContrastRestored.toString()})()`));
  for(const appearance of ['oled','soft']){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:{'127.0.0.1':'recolor'}})`);await wait(450);
    await page.go(server.origin+'/google-analytics.html');await wait(700);
    checks.push(...(await page.eval(`(${googleAnalyticsScenario.toString()})()`)).map(c=>({...c,name:appearance+' / '+c.name})));
    const shot=await page.screenshot();writeFileSync(join(output,'google-analytics-'+appearance+'.png'),shot);
    checks.push(...googleAnalyticsPaint(shot,await page.eval(`(${googleAnalyticsProbe.toString()})()`)));
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push(await page.eval(`(${googleAnalyticsRestored.toString()})()`));
  }
  for(const mode of ['auto','recolor']){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:'oled',siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/app-store-icons.html');await wait(700);
    for(const state of ['initial','native-filter-removed','native-filter-restored']){
      if(state!=='initial'){await page.eval(`(${appStoreIconsToggle.toString()})()`);await wait(450)}
      const shot=await page.screenshot();writeFileSync(join(output,'app-store-'+mode+'-'+state+'.png'),shot);
      checks.push(...appStoreIconsPaint(shot,await page.eval(`(${appStoreIconsProbe.toString()})()`)).map(c=>({...c,name:mode+' / '+state+' / '+c.name})));
    }
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push(await page.eval(`(${appStoreIconsRestored.toString()})()`));
  }
  for(const [mode,appearance] of [['auto','oled'],['recolor','oled'],['recolor','soft']]){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/apple-ads-controls.html');await wait(700);
    checks.push(...(await page.eval(`(${appleAdsControlsScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+appearance+' / '+c.name})));
    const shot=await page.screenshot();writeFileSync(join(output,'apple-ads-'+mode+'-'+appearance+'.png'),shot);
    checks.push(...appleAdsControlsPaint(shot,await page.eval(`(${appleAdsControlsProbe.toString()})()`)).map(c=>({...c,name:mode+' / '+appearance+' / '+c.name})));
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push(await page.eval(`(${appleAdsControlsRestored.toString()})()`));
  }
  for(const [mode,appearance] of [['auto','oled'],['recolor','oled'],['recolor','soft']]){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/google-docs.html');await wait(600);
    checks.push(...(await page.eval(`(${googleDocsScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+appearance+' / '+c.name})));
    const shot=await page.screenshot();writeFileSync(join(output,'google-docs-'+mode+'-'+appearance+'.png'),shot);
    checks.push(...googleDocsPaint(shot,await page.eval(`(${googleDocsProbe.toString()})()`)));
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push(await page.eval(`(${googleDocsRestored.toString()})()`));
  }
  for(const [mode,appearance] of [['auto','oled'],['recolor','oled'],['recolor','soft']]){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/ring-fields.html');await wait(700);
    checks.push(...(await page.eval(`(${ringFieldsScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+appearance+' / '+c.name})));
    const shot=await page.screenshot();writeFileSync(join(output,'ring-fields-'+mode+'-'+appearance+'.png'),shot);
    checks.push(...ringFieldsPaint(shot,await page.eval(`(${ringFieldsProbe.toString()})()`)).map(c=>({...c,name:mode+' / '+appearance+' / '+c.name})));
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push(await page.eval(`(${ringFieldsRestored.toString()})()`));
  }
  for(const [mode,appearance] of [['auto','oled'],['recolor','oled'],['recolor','soft']]){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/layer-utilities.html');await wait(700);
    checks.push(...(await page.eval(`(${layerUtilitiesScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+appearance+' / '+c.name})));
    writeFileSync(join(output,'layer-utilities-'+mode+'-'+appearance+'.png'),await page.screenshot());
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push(await page.eval(`(${layerUtilitiesRestored.toString()})()`));
  }
  for(const [mode,appearance] of [['auto','oled'],['recolor','oled'],['recolor','soft']]){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/vivid-band-page.html');await wait(900);
    for(const id of ['headerTop','navTeamText','headerTop','navBookText','headerTop','navStoryText','cardPad','cardHeading','cardStrong','cardAddress','cardHours','cardPhone','plain']){const r=JSON.parse(await page.eval(`JSON.stringify(document.getElementById(${JSON.stringify(id)}).getBoundingClientRect())`));await page.hover(Math.round(r.left+Math.min(r.width/2,40)),Math.round(r.top+Math.min(r.height/2,12)));await wait(120)}await page.hover(5,700);await wait(700);
    checks.push(...(await page.eval(`(${vividBandScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+appearance+' / '+c.name})));
    writeFileSync(join(output,'vivid-band-'+mode+'-'+appearance+'.png'),await page.screenshot());
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push({...await page.eval(`(${vividBandRestored.toString()})()`),name:mode+' / '+appearance+' / Vivid band: disable restores authored colors'});
  }
  for(const site of ['auto','deepen']){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:'oled',siteRules:${site==='auto'?'{}':"{'127.0.0.1':'deepen'}"}})`);await wait(450);
    await page.go(server.origin+'/gray-console-page.html');await wait(900);
    checks.push(...(await page.eval(`(${grayConsoleScenario.toString()})()`)).map(c=>({...c,name:site+' / '+c.name})));
    writeFileSync(join(output,'gray-console-'+site+'.png'),await page.screenshot());
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push({...await page.eval(`(${grayConsoleRestored.toString()})()`),name:site+' / Gray console: disable restores authored colors'});
  }
  for(const [mode,appearance] of [['auto','oled'],['recolor','oled'],['recolor','soft']]){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/stretched-radio-page.html');await wait(900);
    checks.push(...(await page.eval(`(${stretchedRadioScenario.toString()})()`)).map(c=>({...c,name:mode+' / '+appearance+' / '+c.name})));
    writeFileSync(join(output,'stretched-radio-'+mode+'-'+appearance+'.png'),await page.screenshot());
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push({...await page.eval(`(${stretchedRadioRestored.toString()})()`),name:mode+' / '+appearance+' / Stretched radio: disable restores authored colors'});
  }
  for(const [mode,appearance,query] of [['auto','oled',''],['deepen','oled',''],['auto','oled','?light'],['recolor','soft','?light']]){
    const label=mode+' / '+appearance+(query?' / light page':' / dark page');
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:${mode==='auto'?'{}':`{'127.0.0.1':${JSON.stringify(mode)}}`}})`);await wait(450);
    await page.go(server.origin+'/material-checkbox-page.html'+query);await wait(900);
    checks.push(...(await page.eval(`(${materialCheckboxScenario.toString()})()`)).map(c=>({...c,name:label+' / '+c.name})));
    writeFileSync(join(output,'material-checkbox-'+mode+'-'+appearance+(query?'-light':'-dark')+'.png'),await page.screenshot());
    await options.eval('chrome.storage.sync.set({extensionEnabled:false})');await wait(450);
    checks.push({...await page.eval(`(${materialCheckboxRestored.toString()})()`),name:label+' / Material checkbox: disable restores authored colors'});
  }
  for(const [mode,appearance] of [['auto','oled'],['recolor','soft']]){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,appearance:${JSON.stringify(appearance)},siteRules:${mode==='auto'?'{}':"{'127.0.0.1':'recolor'}"}})`);await wait(450);
    await page.go(server.origin+'/promo-message-frame.html');await wait(1200);
    const probe=await page.eval("(() => { const r = document.getElementById('promo').getBoundingClientRect(); return { x: r.right - 3, y: r.top + 3, outside: r.right + 12, dpr: devicePixelRatio }; })()");
    const shot=await page.screenshot();writeFileSync(join(output,'promo-frame-'+mode+'-'+appearance+'.png'),shot);
    const inside=paintedSample(shot,probe.x*probe.dpr,probe.y*probe.dpr),outside=paintedSample(shot,probe.outside*probe.dpr,probe.y*probe.dpr);
    checks.push({name:mode+' / '+appearance+' / Short payment message frame shows the page behind it, not a gray box',ok:!!inside&&!!outside&&inside.every((v,i)=>Math.abs(v-outside[i])<=3),detail:JSON.stringify({inside,outside})});
  }
  await options.eval("chrome.storage.sync.set({appearance:'oled'})");
  for(const mode of ['deepen','invert']){
    await options.eval(`chrome.storage.sync.set({extensionEnabled:true,siteRules:{'127.0.0.1':${JSON.stringify(mode)}}})`);await wait(450);
    await page.go(server.origin+'/google-docs.html');await wait(600);
    await page.eval("document.documentElement.setAttribute('data-oled-night-site','google-docs')");
    checks.push({...await page.eval(`(${googleDocsRestored.toString()})()`),name:mode+' / Docs canvas is not inverted a second time'});
  }
  await options.eval("chrome.storage.sync.set({appearance:'oled'})");
  await options.eval("chrome.storage.sync.set({extensionEnabled:true,siteRules:{'127.0.0.1':'deepen'}})");await wait(450);
  await page.go(server.origin+'/apple-ads-controls.html');await wait(700);
  checks.push({...await page.eval(`(${appleAdsControlsRestored.toString()})()`),name:'Apple Ads Explicit Deepen preserves native controls'});
  await page.go(server.origin+'/reported-controls.html');await wait(700);
  checks.push({name:'Explicit Deepen blacks only preserves bright generated surfaces',ok:await page.eval("getComputedStyle(document.getElementById('save-chrome'),'::after').backgroundColor==='rgb(255, 191, 25)'"),detail:''});
  checks.push({name:'Explicit Deepen preserves native raised card depth',ok:await page.eval("getComputedStyle(document.getElementById('native-panel')).backgroundColor==='rgb(28, 28, 28)'"),detail:''});
  await page.go(server.origin+'/retained-surfaces.html');await wait(700);
  checks.push(...(await page.eval(`(${retainedSurfacesScenario.toString()})()`)).map(c=>({...c,name:'deepen / '+c.name})));
}finally{await browser?.close();await server.close()}
writeFileSync(join(output,'results.json'),JSON.stringify(checks,null,2));for(const c of checks)console.log((c.ok?'PASS ':'FAIL ')+c.name+' '+c.detail);
mkdirSync(join(root,'dist/lab-results'),{recursive:true});writeFileSync(join(root,'dist/lab-results/reported-controls-chrome.json'),JSON.stringify(componentReceipt('Chrome',{fixtures:['finance-controls.html','promo-message-frame.html','google-docs.html','apple-ads-controls.html','ring-fields.html','layer-utilities.html','app-store-icons.html','google-analytics.html','reported-controls.html','calendar-booking.html','retained-surfaces.html','layered-surfaces.html','logo-contrast.html','vivid-band-page.html','gray-console-page.html','stretched-radio-page.html','material-checkbox-page.html'],modes:['auto','recolor','soft','deepen','invert'],checks}),null,2));
if(checks.some(c=>!c.ok))process.exitCode=1;
