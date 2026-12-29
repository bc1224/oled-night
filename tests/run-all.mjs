// Runs every local suite in a few parallel lanes and prints one line for each.
// node tests/run-all.mjs [--engine invert] [--only name,name] [--lanes 4] [--out dir]
// The recolor engine is the default here because most suites describe it; the
// invert engine runs the suites whose promises hold for both.
import {spawn} from 'node:child_process';
import {mkdirSync,readdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';

const root=resolve(import.meta.dirname,'..'),args=process.argv.slice(2);
const value=(name,fallback)=>{const i=args.indexOf(name);return i<0?fallback:args[i+1]};
const engine=value('--engine','recolor'),out=resolve(value('--out',join(root,'dist/suites',engine))),only=value('--only','').split(',').filter(Boolean);
if(!['recolor','invert'].includes(engine))throw Error('--engine is recolor or invert');
mkdirSync(out,{recursive:true});
const e2e=name=>[name,['node',`tests/e2e/${name}.mjs`]],lab=name=>[name,['node',`tests/lab/${name}.mjs`]];
const units=['tests','tests/lab'].flatMap(dir=>readdirSync(join(root,dir)).filter(file=>file.endsWith('.test.js')).map(file=>[`unit:${file}`,['node',`${dir}/${file}`]]));
const both=[...['text-hover','large-layout-hover','first-hover-work','row-hover-work','nested-hover-work','page-update-work','text-field-typing','typing-churn','task-mutation-batching','head-metadata','gmail-large-css','amazon-search','youtube-chat','shortcut-conflicts','report-ui'].map(e2e),...['run-navigation-work','run-late-sheet','qa-interface'].map(lab)];
const recolor=[['e2e',['node','tests/e2e/run.mjs']],['firefox',['node','tests/firefox/run.mjs']],['firefox-hover',['node','tests/firefox/run.mjs','--text-hover']],['lint',['npm','run','lint:firefox']],
  ...['dark-page-fields','chatgpt-startup','historical-fixes'].map(e2e),...['run-cvs','run-chrome','run-firefox','run-oled-components','run-oled-firefox','run-chatgpt-streaming','run-compact-switches','run-compact-switches-firefox','run-reported-controls'].map(lab),
  ['performance',['node','tests/lab/run-performance.mjs','--correctness']],...units];
const queue=(engine==='invert'?both:[...recolor,...both]).filter(([name])=>!only.length||only.includes(name)),results=[];
const run=([name,[command,...rest]])=>new Promise(done=>{
  const started=Date.now(),windows=command==='npm'&&process.platform==='win32';let log='';
  const child=spawn(windows?'npm.cmd':command==='node'?process.execPath:command,rest,{cwd:root,shell:windows,windowsHide:true,env:{...process.env,OLED_ENGINE:engine}});
  for(const stream of[child.stdout,child.stderr])stream.on('data',data=>log+=data);
  child.on('close',code=>{writeFileSync(join(out,`${name.replace(':','-')}.log`),log);results.push({name,code});
    if(code||!name.startsWith('unit:'))console.log(`${code?'FAIL':'ok  '} ${name} ${Math.round((Date.now()-started)/1000)}s`);
    if(code){const lines=log.split(/\r?\n/),reasons=lines.filter(line=>/^\s*(FAIL|not ok|\w*Error\b)/.test(line));console.log((reasons.length?reasons.slice(0,20):lines.slice(-15)).map(line=>`     ${line.slice(0,4000)}`).join('\n'))}
    done()});
});
await Promise.all(Array.from({length:+value('--lanes','4')},async()=>{for(let job;job=queue.shift();)await run(job)}));
const failed=results.filter(result=>result.code);
console.log(`${results.length-failed.length}/${results.length} suites passed on the ${engine} engine${failed.length?`; failed: ${failed.map(result=>result.name).join(', ')}`:''}`);
process.exitCode=failed.length?1:0;
