import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {makeOrderServer} from './order-browser.mjs';
const s=makeOrderServer();s.listen(0,'127.0.0.1');await once(s,'listening');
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
 for(let i=0;i<100;i++){if(await ev("!!document.getElementById('create')"))break;await wait(50)}
 const checks=[];
 for(const width of [1200,390]){
  await cmd('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width===390});
  const sequence=['create','execute','credit','credit','execute','result','execute'],expected=['ORDERED','BLOCKED','PAID_MOCK','CREDIT_BLOCKED','EXECUTED','RECOVERED','BLOCKED'];
  let id,proof;
  for(let i=0;i<sequence.length;i++){
   const r=await ev("(async()=>{const b=document.getElementById('"+sequence[i]+"');b.click();for(let j=0;j<100&&b.disabled;j++)await new Promise(r=>setTimeout(r,20));return {state:document.getElementById('status').textContent,order:document.getElementById('order').textContent,proof:JSON.parse(document.getElementById('output').textContent),overflow:document.documentElement.scrollWidth>innerWidth}})()");
   assert.equal(r.state,expected[i]);assert.equal(r.overflow,false);
   if(i===0)id=r.order;else assert.equal(r.order,id);
   if(i===4){proof=r.proof.value;assert.equal(proof.match,true);assert.equal(proof.payment,'MOCK')}
   if(i===5)assert.deepEqual(r.proof.value,proof);
   checks.push({width,step:sequence[i],state:r.state,id:r.order});
  }
 }
 console.log(JSON.stringify({browser:'Chrome CDP',checks},null,2));
}finally{ws?.close();chrome.kill();await once(chrome,'exit').catch(()=>{});await rm(dir,{recursive:true,force:true});await new Promise(r=>s.close(r));}
