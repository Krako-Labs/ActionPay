import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {makeServer,labels} from './interactive.mjs';
const s=makeServer();s.listen(0,'127.0.0.1');await once(s,'listening');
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
 await cmd('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
 await cmd('Page.navigate',{url});
 for(let i=0;i<100;i++){if(await ev("!!document.getElementById('run')"))break;await wait(50)}
 assert.ok(await ev("!!document.getElementById('run')"));
 const out=process.env.CAPTURE_DIR;assert.ok(out);await mkdir(out,{recursive:true});
 const seen=[];const segments=[];let frame=0;let segmentStart=0;let sponsor=null;let recording=true;const start=Date.now();
 const capture=async()=>{while(recording){const at=Date.now();const im=await cmd('Page.captureScreenshot',{format:'jpeg',quality:75});await writeFile(join(out,String(frame++).padStart(5,'0')+'.jpg'),Buffer.from(im.data,'base64'));await wait(Math.max(0,250-(Date.now()-at)));}};
 const recordingTask=capture();try{
 await wait(1800);
 for(const i of [3, 4, 5]){
  await ev("document.getElementById('scenario').value='"+i+"';document.getElementById('scenario').focus();true");await wait(1300);
  const r=await ev("(async()=>{const b=document.getElementById('run');b.focus();b.click();for(let j=0;j<100&&b.disabled;j++)await new Promise(r=>setTimeout(r,20));const p=JSON.parse(document.getElementById('proof').textContent);return {action:document.getElementById('decision').textContent,label:p.result.label,runId:p.runId,evidence:document.getElementById('evidence-mode').textContent,overflow:document.documentElement.scrollWidth>innerWidth};})()");
  assert.equal(r.action,["BLOCKED", "EXECUTED", "BLOCKED", "BLOCKED", "EXECUTED", "BLOCKED", "MISMATCH"][i]);assert.equal(r.label,labels[i]);assert.equal(r.overflow,false);assert.match(r.evidence,/^Evidence: .+/);seen.push({scenario:i,...r});await wait(4300);segments.push({start:segmentStart,end:frame,label:r.label});segmentStart=frame;
 }
 assert.equal(new Set(seen.map(x=>x.runId)).size,seen.length);
 await ev("document.getElementById('sponsor-run').scrollIntoView({block:'center'});true");await wait(500);
 const r=await ev("(async()=>{const b=document.getElementById('sponsor-run');b.scrollIntoView({block:'center'});b.click();for(let j=0;j<650&&b.disabled;j++)await new Promise(r=>setTimeout(r,200));return {status:document.getElementById('sponsor-status').textContent,summary:document.getElementById('sponsor-summary').textContent,proof:document.getElementById('sponsor-proof').textContent,busy:b.disabled,overflow:document.documentElement.scrollWidth>innerWidth};})()");
 assert.equal(r.busy,false);assert.match(r.status,/^Chain 133/);assert.equal(r.overflow,false);const proof=JSON.parse(r.proof);assert.equal(proof.chainId,133);assert.equal(proof.project,"ActionPay");assert.equal(proof.payment,'NOT_EXECUTED');sponsor={status:r.status,summary:r.summary,proof};await wait(4500);segments.push({start:segmentStart,end:frame,label:'Actual read-only chain check'});
 }finally{recording=false;await recordingTask;}
 console.log(JSON.stringify({kind:'live browser recording; sampled frames, scripted interactions, no wallet or payment',checks:seen,segments,sponsor,frames:frame,elapsedMs:Date.now()-start},null,2));
}finally{ws?.close();chrome.kill();await once(chrome,'exit').catch(()=>{});await rm(dir,{recursive:true,force:true});await new Promise(r=>s.close(r));}
