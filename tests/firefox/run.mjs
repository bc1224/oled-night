import { createServer } from 'node:http';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import webExt from 'web-ext';
import {reportAttachmentsScenario} from '../e2e/report-attachments-scenario.mjs';
import {colorPaletteScenario,colorPaletteRestored} from '../e2e/color-palette-scenario.mjs';
import {textHoverEvents} from '../e2e/text-hover-scenario.mjs';
import {inkLocalityScenario} from '../e2e/ink-locality-scenario.mjs';
import {darkLayoutInkScenario} from '../e2e/dark-layout-ink-scenario.mjs';
import {componentReceipt} from '../lab/component-receipt.mjs';
import {lightSurfaceProbe} from '../e2e/light-surface-scenario.mjs';

const root = resolve(import.meta.dirname, '../..');
const temp = mkdtempSync(join(tmpdir(), 'oled-night-firefox-test-'));
let runner, timer;
let resolveResult;
const result = new Promise(r => { resolveResult = r; });
const server = createServer((req, res) => {
  if (req.url === '/result' && req.method === 'POST') {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => { resolveResult(JSON.parse(body)); res.end('ok'); }); return;
  }
  try {
    const file = req.url.split('?')[0].slice(1);
    if (!/^[a-z-]+\.(html|svg)$/.test(file)) throw Error('invalid path');
    res.setHeader('content-type', file.endsWith('.svg') ? 'image/svg+xml' : 'text/html');
    res.end(readFileSync(join(root, 'tests/e2e/site', file)));
  } catch { res.statusCode = 404; res.end(); }
});
try {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  cpSync(join(root, 'dist/firefox'), temp, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(temp, 'manifest.json')));
  manifest.background.scripts.push('test-driver.js');
  writeFileSync(join(temp, 'manifest.json'), JSON.stringify(manifest));
  const driver=process.argv.includes('--text-hover')?'text-hover-driver.js':process.argv.includes('--page-fixes')?'page-fixes-driver.js':'driver.js';
  writeFileSync(join(temp, 'test-driver.js'), `const TEST_ORIGIN = ${JSON.stringify(origin)};\nconst textHoverEvents = ${textHoverEvents.toString()};\n${driver==='text-hover-driver.js'?'const inkLocalityScenario = '+inkLocalityScenario.toString()+';\nconst darkLayoutInkScenario = '+darkLayoutInkScenario.toString()+';\n':''}const lightSurfaceProbe = ${lightSurfaceProbe.toString()};
const colorPaletteScenario = ${colorPaletteScenario.toString()};\nconst colorPaletteRestored = ${colorPaletteRestored.toString()};\n` + readFileSync(join(root, 'tests/firefox',driver), 'utf8'));
  for (const page of ['options.html', 'popup.html']) {
    const path = join(temp, page);
    writeFileSync(path, readFileSync(path, 'utf8').replace('</body>', '<script src="test-ui.js"></script></body>'));
  }
  writeFileSync(join(temp, 'test-ui.js'), 'const reportAttachmentsScenario='+reportAttachmentsScenario.toString()+';\n'+readFileSync(join(root, 'tests/firefox/ui.js'),'utf8'));
  runner = await webExt.cmd.run({ sourceDir: temp, artifactsDir: temp, firefox: process.env.FIREFOX_PATH || (process.platform === 'win32' ? 'C:/Program Files/Mozilla Firefox/firefox.exe' : 'firefox'), args: ['-headless'], noReload: true, noInput: true }, { shouldExitProgram: false });
  const checks = await Promise.race([result, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Firefox tests timed out')), 180000); })]);
  if(process.argv.includes('--text-hover')){
    mkdirSync(join(root,'dist/lab-results'),{recursive:true});
    writeFileSync(join(root,'dist/lab-results/text-hover-firefox.json'),JSON.stringify(componentReceipt('Firefox',{
      completed:true,fixtures:['text-hover.html','ink-locality.html','dark-layout.html'],modes:['recolor-oled','recolor-soft','automatic-crush'],states:['pointer-events','focus','mutation','slot-update','insert','disabled','ancestor-locality','native-dark-layout'],
      checks:checks.map(check=>({...check,coverage:check.name.endsWith('artworkPreserved')?'media':'text'}))
    }),null,2));
  }
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name}${c.detail ? ': ' + c.detail : ''}`);
  if (checks.some(c => !c.ok)) process.exitCode = 1;
  console.log(`${checks.filter(c => c.ok).length}/${checks.length} Firefox checks passed`);
} finally {
  clearTimeout(timer);
  if (runner) await runner.exit();
  await new Promise(r => server.close(r));
  // Only remove the exact mkdtemp directory owned by this test.
  rmSync(temp, { recursive: true, force: true });
}
