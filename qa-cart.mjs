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
 await cmd('Page.navigate',{url});
 for(let i=0;i<100;i++){if(await ev("!!document.getElementById('run')"))break;await wait(50)}
 assert.equal(await ev("document.getElementById('scenario').options.length"),labels.length);
 await cmd('Emulation.setDeviceMetricsOverride',{width:1200,height:900,deviceScaleFactor:1,mobile:false});
 const r=await ev("(async()=>{const b=document.getElementById('cart-run');b.click();for(let j=0;j<800&&b.disabled;j++)await new Promise(r=>setTimeout(r,200));return {status:document.getElementById('cart-status').textContent,summary:document.getElementById('cart-status').textContent,proof:document.getElementById('cart-proof').textContent,busy:b.disabled,overflow:document.documentElement.scrollWidth>innerWidth};})()");
 assert.equal(r.busy,false);assert.match(r.status,/^AWAITING_RECIPIENT_CONFIRMATION/);assert.equal(r.overflow,false);const proof=JSON.parse(r.proof);assert.match(proof.mode,/^LOCAL_.*PREVIEW_ONLY$/);assert.equal(proof.chainId,133);assert.equal(proof.payment,'NOT_EXECUTED');assert.equal(proof.recipient,null);assert.equal(proof.payer,null);assert.equal(proof.amountUSD,null);
 await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:1,mobile:true});
 assert.equal(await ev("document.documentElement.scrollWidth>innerWidth"),false);
 console.log(JSON.stringify({browser:'Chrome CDP',desktopAndMobileLayout:true,status:r.status,summary:r.summary,proof},null,2));
}finally{ws?.close();chrome.kill();await once(chrome,'exit').catch(()=>{});await rm(dir,{recursive:true,force:true});await new Promise(r=>s.close(r));}
