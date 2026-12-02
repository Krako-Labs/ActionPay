import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createFixtureTaskService,createHspTaskService} from './settled-task.mjs';
import {fixture} from './settlement-test-fixtures.mjs';
const open=(path,f)=>createFixtureTaskService(path,{resolve:async()=>f});
const cwd=fileURLToPath(new URL('.',import.meta.url));
test('finalized receipt unlocks one durable actual fixed-file read, never mock/HSP mixing',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'actionpay-settled-')),path=join(dir,'db');const f=fixture();let s=open(path,f);
  try{
    assert.ok(s.register(f.order));assert.equal(s.register(f.order),false);assert.equal(s.execute(f.order.id),null);
    assert.equal((await s.reconcile(f.order.id)).status,'PAID');const result=s.execute(f.order.id);
    assert.equal(result.match,true);assert.ok(result.bytes>0);assert.equal(result.payment,'FIXTURE_HSP_SCHEMA');s.close();s=open(path,f);
    assert.deepEqual(s.result(f.order.id),result);assert.equal(s.execute(f.order.id),null);
    assert.throws(()=>createHspTaskService(path),/Fixture\/live database mismatch/);
  }finally{s.close();rmSync(dir,{recursive:true,force:true});}
});
test('receipt cannot pay another task; pending timeout can reconcile without resubmission',async()=>{
  const f=fixture(),g=fixture('second');let current=f;const s=createFixtureTaskService(':memory:',{resolve:async order=>order.id===f.order.id?current:g});
  try{
    assert.ok(s.register(f.order));assert.ok(s.register(g.order));
    current=structuredClone(f);current.response.status='payment-timeout';assert.equal((await s.reconcile(f.order.id)).status,'PENDING');assert.equal(s.execute(f.order.id),null);
    current=f;assert.equal((await s.reconcile(f.order.id)).status,'PAID');
    assert.equal((await s.reconcile(g.order.id)).reason,'RECEIPT_ALREADY_USED');assert.equal(s.execute(g.order.id),null);
  }finally{s.close();}
});
test('untrusted JSON cannot be credited and missing read-only approval holds live service',async()=>{
  const f=fixture(),s=createHspTaskService(':memory:');const prior=process.env.HSP_QA_READ_ONLY_CONFIRMED;delete process.env.HSP_QA_READ_ONLY_CONFIRMED;
  try{
    assert.ok(s.register(f.order));assert.equal(s.credit,undefined);
    assert.equal((await s.reconcile(f.order.id)).reason,'SETTLEMENT_UNAVAILABLE');assert.equal(s.execute(f.order.id),null);
  }finally{s.close();if(prior!==undefined)process.env.HSP_QA_READ_ONLY_CONFIRMED=prior;}
});
test('abrupt process death before SQLite commit keeps paid task recoverable',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'actionpay-crash-')),path=join(dir,'db'),f=fixture();let s=open(path,f);
  try{
    s.register(f.order);await s.reconcile(f.order.id);s.close();
    const code="import {createFixtureTaskService} from './settled-task.mjs'; import {readFileSync} from 'node:fs'; const s=createFixtureTaskService(process.argv[1],{resolve:async()=>({}),read:()=>{readFileSync('./core.mjs');process.kill(process.pid,'SIGKILL');}});s.execute('order-one');";
    const dead=spawnSync(process.execPath,['--input-type=module','-e',code,path],{cwd,encoding:'utf8',timeout:10000});
    assert.equal(dead.signal,'SIGKILL');s=open(path,f);assert.equal(s.state(f.order.id).state,'PAID');assert.equal(s.result(f.order.id),null);
    const value=s.execute(f.order.id);assert.equal(value.match,true);assert.equal(s.execute(f.order.id),null);
  }finally{s.close();rmSync(dir,{recursive:true,force:true});}
});
test('separate concurrent processes commit only one task result',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'actionpay-race-')),path=join(dir,'db'),f=fixture();let s=open(path,f);
  try{
    s.register(f.order);await s.reconcile(f.order.id);s.close();
    const code="import {createFixtureTaskService} from './settled-task.mjs'; const s=createFixtureTaskService(process.argv[1],{resolve:async()=>({})});try{console.log(JSON.stringify(s.execute('order-one')))}finally{s.close()}";
    const run=()=>new Promise((resolve,reject)=>{const p=spawn(process.execPath,['--input-type=module','-e',code,path],{cwd});let out='',err='';p.stdout.on('data',c=>out+=c);p.stderr.on('data',c=>err+=c);p.on('error',reject);p.on('exit',c=>c===0?resolve(JSON.parse(out)):reject(Error(err)));});
    const results=await Promise.all([run(),run()]);assert.equal(results.filter(Boolean).length,1);s=open(path,f);assert.deepEqual(s.result(f.order.id),results.find(Boolean));
  }finally{s.close();rmSync(dir,{recursive:true,force:true});}
});
