import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {summary,run} from './task-checkout-cli.mjs';
import {TaskCheckout} from './task-checkout.mjs';
import {fixture,toFinalizedMandate} from './task-checkout-fixture.mjs';
test('operator summary does not expose signature or spend-capable finalizer bytes',async()=>{
 const f=fixture(),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toFinalizedMandate(ledger,f),full=ledger.get(id),safe=summary(full);
  assert.ok(full.finalized.payment_mandate_json);assert.equal(safe.state,'AWAITING_SUBMISSION_APPROVAL');
  const value=JSON.stringify(safe);for(const secret of ['payment_mandate_json','fixture.user.authorization','payment_payload','eip712','5'.repeat(130)])assert.equal(value.includes(secret),false);
  await assert.rejects(run(['unknown','db','id']),/Usage/);
  await assert.rejects(run(['confirm','db','id','SIGN']),/argument count/);
 }finally{ledger.close();}
});
test('operator fixture walkthrough runs full checkout and real task with no live network',()=>{
 const r=spawnSync(process.execPath,[fileURLToPath(new URL('./task-checkout-demo.mjs',import.meta.url))],{encoding:'utf8',timeout:10000,maxBuffer:100000});
 assert.equal(r.status,0,r.stderr);const v=JSON.parse(r.stdout);
 for(const k of ['exactTypedData','exactMandate','blockedBeforeFinality','taskMatch','recoveredSameResult','noGatewayCallsOnResultRecovery'])assert.equal(v[k],true,k);
 assert.equal(v.fixtureCreateCount,1);assert.equal(v.fixtureSubmitCount,1);assert.equal(v.liveNetworkCalls,0);assert.equal(v.realPayments,0);
 assert.equal(v.states.at(-1),'FULFILLED');assert.ok(v.bytesRead>0);
});
