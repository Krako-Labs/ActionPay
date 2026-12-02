import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {makePreview,allowed} from './preview.mjs';
import {labels} from './interactive.mjs';
const s=makePreview();s.listen(0,'127.0.0.1');await once(s,'listening');
const url='http://127.0.0.1:'+s.address().port;
const dir=await mkdtemp(join(tmpdir(),'hsk-local-qa-'));
const chrome=spawn(process.env.CHROME_BIN||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
let ws;const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let port;for(let i=0;i<100&&!port;i++){try{port=(await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{await wait(100)}}assert.ok(port);
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await once(ws,'open');
 let seq=0;const pending=new Map();ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(pending.has(m.id)){const [resolve,reject]=pending.get(m.id);pending.delete(m.id);m.error?reject(Error(m.error.message)):resolve(m.result)}});
 const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}))});
 const ev=async expression=>{const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error('browser evaluation failed');return r.result.value};
 await cmd('Page.navigate',{url});
 for(let i=0;i<100;i++){if(await ev("!!document.getElementById('run')"))break;await wait(50)}
 assert.equal(await ev("document.getElementById('scenario').options.length"),allowed.length);
 const expected=["BLOCKED", "EXECUTED", "BLOCKED", "BLOCKED", "EXECUTED", "BLOCKED", "MISMATCH"];const captures=[3, 4, 5];const captureDir=process.env.CAPTURE_DIR;if(captureDir)await mkdir(captureDir,{recursive:true});let shot=0;
 const seen=[];
 for(const width of [1200,390]){
  await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width===390});
  for(const i of allowed){
   const r=await ev("(async()=>{const q=document.getElementById('scenario'),b=document.getElementById('run');q.value='"+i+"';b.click();for(let j=0;j<100&&b.disabled;j++)await new Promise(r=>setTimeout(r,20));const p=JSON.parse(document.getElementById('proof').textContent);return {action:document.getElementById('decision').textContent,label:p.result.label,runId:p.runId,scenarioId:p.scenarioId,evidence:document.getElementById('evidence-mode').textContent,overflow:document.documentElement.scrollWidth>innerWidth};})()");
   assert.equal(r.action,expected[i]);assert.equal(r.scenarioId,i);assert.equal(r.label,labels[i]);assert.equal(r.overflow,false);assert.match(r.evidence,/^Evidence: .+/);seen.push({width,...r});if(captureDir&&width===1200&&captures.includes(i)){const image=await cmd('Page.captureScreenshot',{format:'png'});await writeFile(join(captureDir,String(shot++).padStart(2,'0')+'.png'),Buffer.from(image.data,'base64'));}
  }
 }
 assert.equal(new Set(seen.map(x=>x.runId)).size,seen.length);
 const cleared=await ev("(()=>{const q=document.getElementById('scenario');q.selectedIndex=0;q.dispatchEvent(new Event('change'));return {proof:document.getElementById('proof').textContent,decision:document.getElementById('decision').textContent,evidence:document.getElementById('evidence-mode').textContent,baseline:document.getElementById('baseline').textContent,status:document.getElementById('status').textContent};})()");
 assert.deepEqual(cleared,{proof:'',decision:'',evidence:'',baseline:'',status:'Scenario changed · run to see its result'});

 console.log(JSON.stringify({browser:'Chrome CDP',checks:seen,staleSelectionCleared:cleared},null,2));
}finally{ws?.close();chrome.kill();await once(chrome,'exit').catch(()=>{});await rm(dir,{recursive:true,force:true});await new Promise(r=>s.close(r));}
