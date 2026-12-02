import test from 'node:test';import assert from 'node:assert/strict';import {once} from 'node:events';import {makeOrderServer} from './order-browser.mjs';
test('browser order API retains one id across requests, blocks pre-payment and replay',async()=>{const s=makeOrderServer();s.listen(0,'127.0.0.1');await once(s,'listening');const url='http://127.0.0.1:'+s.address().port;const post=async(path,headers={})=>(await fetch(url+path,{method:'POST',headers})).json();try{assert.match(await(await fetch(url)).text(),/Order lifecycle/);const o=await post('/order');assert.equal(o.state,'ORDERED');const p='/order/'+o.id+'/';const states=[];for(const op of ['execute','credit','credit','execute','result','execute'])states.push(await post(p+op));assert.deepEqual(states.map(x=>x.state),['BLOCKED','PAID_MOCK','CREDIT_BLOCKED','EXECUTED','RECOVERED','BLOCKED']);assert.deepEqual(states[3].value,states[4].value);assert.equal(states[3].value.match,true);assert.equal((await post(p+'execute',{origin:'https://example.invalid'})).state,'ORIGIN_BLOCKED');assert.equal((await post('/order/00000000-0000-0000-0000-000000000000/execute')).state,'UNKNOWN_ORDER');console.log(JSON.stringify({order:o.id,states:states.map(x=>x.state),hash:states[3].value.actualHash,resultRecovered:true,payment:'MOCK'}))}finally{await new Promise(r=>s.close(r))}});

test('actual server process restart restores same order, signer and completed result',async()=>{
  const {mkdtempSync,rmSync,existsSync,statSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');const {join}=await import('node:path');
  const {spawn}=await import('node:child_process');const {fileURLToPath}=await import('node:url');
  const dir=mkdtempSync(join(tmpdir(),'actionpay-server-restart-'));const children=[];
  async function start(){
    const child=spawn(process.execPath,[fileURLToPath(new URL('./order-browser.mjs',import.meta.url))],{env:{...process.env,ACTIONPAY_STATE_DIR:dir,PORT:'0'},stdio:['ignore','pipe','pipe']});children.push(child);
    const url=await new Promise((resolve,reject)=>{let out='';const timer=setTimeout(()=>reject(Error('server timeout')),5000);child.stdout.on('data',c=>{out+=c;const m=out.match(/http:\/\/127\.0\.0\.1:[0-9]+/);if(m){clearTimeout(timer);resolve(m[0]);}});child.once('error',reject);child.once('exit',c=>{clearTimeout(timer);reject(Error('server exit '+c));});});
    return {child,url,post:async path=>(await fetch(url+path,{method:'POST'})).json()};
  }
  const stop=async child=>{const ended=once(child,'exit');child.kill('SIGKILL');await ended;};
  try{
    let server=await start();const o=await server.post('/order');const path='/order/'+o.id+'/';
    assert.equal((await server.post(path+'credit')).state,'PAID_MOCK');await stop(server.child);
    server=await start();const list=await(await fetch(server.url+'/orders')).json();
    assert.equal(list.persistence,'PERSISTENT');assert.equal(list.orders[0].id,o.id);
    const executed=await server.post(path+'execute');assert.equal(executed.state,'EXECUTED');assert.equal(executed.value.match,true);
    await stop(server.child);server=await start();
    assert.deepEqual((await server.post(path+'result')).value,executed.value);
    assert.equal((await server.post(path+'execute')).state,'BLOCKED');
    assert.equal((await server.post(path+'credit')).state,'CREDIT_BLOCKED');
    assert.ok(existsSync(join(dir,'order.sqlite')));assert.equal(statSync(join(dir,'mock-private.pem')).mode&0o077,0);
  }finally{for(const child of children)if(child.exitCode===null&&child.signalCode===null){await stop(child);}rmSync(dir,{recursive:true,force:true});}
});
