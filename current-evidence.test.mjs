import test from 'node:test';import assert from 'node:assert/strict';import {once} from 'node:events';import {makeServer} from './interactive.mjs';
test('current endpoint reruns, rejects concurrent/cross-origin calls and fails closed',async()=>{
 let count=0,release;const s=makeServer(async()=>{count++;if(count===1)await new Promise(r=>release=r);if(count===3)throw Error('test failure');return {status:'TEST_ONLY',count};});
 s.listen(0,'127.0.0.1');await once(s,'listening');const u='http://127.0.0.1:'+s.address().port+'/current-evidence';
 try{assert.equal((await fetch(u)).status,404);assert.equal((await fetch(u,{method:'POST',headers:{origin:'https://invalid.example'}})).status,403);
 const a=fetch(u,{method:'POST'});while(!release)await new Promise(r=>setTimeout(r,5));assert.equal((await fetch(u,{method:'POST'})).status,409);release();
 const x=await(await a).json(),y=await(await fetch(u,{method:'POST'})).json();assert.notEqual(x.runId,y.runId);assert.equal(x.result.count,1);assert.equal(y.result.count,2);
 assert.equal((await fetch(u,{method:'POST'})).status,503);assert.equal((await fetch(u,{method:'POST'})).status,200);assert.equal(count,4);
 }finally{await new Promise(r=>s.close(r));}
});
