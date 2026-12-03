import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {TaskCheckout,paymentReport,readSavedCheckout} from './task-checkout.mjs';
import {fixture,approve,toPrepared,toFinalizedMandate} from './task-checkout-fixture.mjs';
import {pollPayment} from './hsp-payment-poll.mjs';
import {run,summary} from './task-checkout-cli.mjs';

const now=Date.parse('2026-12-03T00:00:00Z');
async function submitted(ledger,f){
 const id=await toFinalizedMandate(ledger,f);
 approve(ledger,id,'SUBMIT',f.now);await ledger.submit(id,f.now);return id;
}
function unpaid(name,value){
 if(name==='query_payment'&&value.status==='payment-required')delete value.payment.tx_signature;
 return value;
}
async function quoteRejected(ledger,f){
 const id=await toFinalizedMandate(ledger,f);approve(ledger,id,'SUBMIT',f.now);
 f.state.mutate=(name,value)=>{
  if(name==='submit_payment'){f.state.status='payment-required';return {data:{code:30043,msg:'Quote expired',data:null}};}
  return unpaid(name,value);
 };
 const result=await ledger.submit(id,f.now);assert.equal(result.state,'QUOTE_REJECTED');
 f.state.mutate=unpaid;return id;
}

test('selected-network gas treatment is disclosed without recomputing the locked amount',async()=>{
 for(const advanced of [true,false]){
  const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
  f.state.mutate=(name,value)=>{if(name==='get_order')value.gas_fee_configs[0].gas_fee_advanced=advanced;return value;};
  try{
   const id=await toPrepared(ledger,f),review=ledger.review(id,'SIGN');
   assert.equal(review.feeTreatment.gasFeeAdvanced,advanced);
   assert.equal(review.feeTreatment.treatment,advanced?'PLATFORM_ADVANCES_NETWORK_FEE':'NETWORK_FEE_INCLUDED_IN_TOKEN_AUTHORIZATION');
   assert.equal(review.tokenTotalRaw,'20001');
   approve(ledger,id,'SIGN',now);
   assert.equal((await ledger.signingRequest(id,now)).eip712.message.value,'20001');
  }finally{ledger.close();}
 }
});

test('missing or ambiguous selected-network fee configuration blocks preparation',async()=>{
 for(const change of [
  value=>{value.gas_fee_configs=null;},
  value=>{value.gas_fee_configs.push({...value.gas_fee_configs[0]});},
  value=>{value.gas_fee_configs[0].network='different-network';},
  value=>{value.gas_fee_configs[0].gas_fee_advanced='false';},
 ]){
  const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
  f.state.mutate=(name,value)=>{if(name==='get_order')change(value);return value;};
  try{await assert.rejects(toPrepared(ledger,f),/gas treatment/);assert.equal(f.seen.some(x=>x.name==='prepare_payment'),false);}
  finally{ledger.close();}
 }
});

test('prepare re-reads changed fee treatment and revokes the old signature approval',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toPrepared(ledger,f);approve(ledger,id,'SIGN',now);
  const previous=ledger.review(id,'SIGN');
  f.state.mutate=(name,value)=>{if(name==='get_order')value.gas_fee_configs[0].gas_fee_advanced=true;return value;};
  await ledger.prepare(id,now+1000);
  assert.equal(ledger.review(id,'SIGN').feeTreatment.gasFeeAdvanced,true);
  assert.notEqual(ledger.review(id,'SIGN').approvalDigest,previous.approvalDigest);
  assert.equal(ledger.get(id).approvals.SIGN,undefined);
 }finally{ledger.close();}
});

test('the documented EIP-3009 primary type is required even when another type has the same fields',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 f.state.mutate=(name,value)=>{
  if(name==='prepare_payment'){
   value.eip712.primaryType='ReceiveWithAuthorization';
   value.eip712.types.ReceiveWithAuthorization=value.eip712.types.TransferWithAuthorization;
   delete value.eip712.types.TransferWithAuthorization;
  }
  return value;
 };
 try{await assert.rejects(toPrepared(ledger,f),/EIP-712 type/);}
 finally{ledger.close();}
});

test('failed payment reason survives reopening and a watcher stops without authorizing the task',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-rule-failure-')),path=join(dir,'checkout.sqlite'),f=fixture(now);
 let ledger=new TaskCheckout(path,f.gateway);
 try{
  const id=await submitted(ledger,f);f.state.status='payment-failed';
  f.state.mutate=(name,value)=>{if(name==='query_payment')value.payment.status_reason='Authorization nonce already used';return value;};
  const watched=await ledger.watch(id);
  assert.equal(watched.mode,'FIXTURE_ONLY');assert.equal(watched.outcome,'STOPPED');
  assert.equal(watched.lastObservation.statusReason,'Authorization nonce already used');
  await assert.rejects(ledger.fulfill(id),/final payment/);
  ledger.close();ledger=new TaskCheckout(path,f.gateway);
  assert.equal(paymentReport(ledger.get(id)).statusReason,'Authorization nonce already used');
  assert.equal(paymentReport(ledger.get(id)).status,'payment-failed');
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true});}
});

test('unknown status and RPC errors retain actual observations and the original identifiers',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await submitted(ledger,f),saved=ledger.get(id);
  f.state.status='payment-future-stage';
  const unknown=await ledger.watch(id);
  assert.equal(unknown.outcome,'UNKNOWN_STATUS');assert.equal(unknown.lastObservation.status,'payment-future-stage');
  assert.equal(ledger.get(id).state,'PAYMENT_UNKNOWN');
  f.state.mutate=(name,value)=>{if(name==='query_payment')throw Object.assign(Error('HSP HTTP 503'),{code:503});return value;};
  const failed=await ledger.watch(id);
  assert.equal(failed.outcome,'QUERY_ERROR');assert.equal(failed.error.code,503);
  assert.equal(failed.paymentRequestId,saved.paymentRequestId);assert.equal(failed.flowId,saved.flowId);
  assert.equal(paymentReport(ledger.get(id)).status,'payment-future-stage');
  assert.equal(paymentReport(ledger.get(id)).queryError.message,'HSP HTTP 503');
  assert.notEqual(ledger.get(id).state,'PAYMENT_FAILED');
 }finally{ledger.close();}
});

test('query report distinguishes missing observations and unverified attribution from approved terms',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await submitted(ledger,f);f.state.status='payment-processing';
  f.state.mutate=(name,value)=>{if(name==='query_payment')value.payment={gas_fee_advanced:false};return value;};
  const current=await ledger.recover(id),report=paymentReport(current);
  for(const key of ['network','recipient','payer','transactionHash','statusReason'])assert.equal(report[key],null,key);
  assert.equal(report.tokenTotalRaw,'20001');assert.equal(report.tokenTotalRawSource,'PREPARE_PAYMENT');
  assert.equal(report.amountUnit,'raw authorization units');assert.equal(report.attributionVerified,true);
  f.state.mutate=(name,value)=>{if(name==='query_payment')value.attribution_verified=false;return value;};
  await assert.rejects(ledger.recover(id),/attribution/);
  assert.equal(summary(ledger.get(id)).reportedPayment.attributionVerified,false);
  await assert.rejects(ledger.fulfill(id),/final payment/);
 }finally{ledger.close();}
});

test('default polling continues past ten minutes through the real fixture ledger without another order or submit',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await submitted(ledger,f),saved=ledger.get(id),pending=[],times=[];
  let clock=0,queries=0;
  const result=await pollPayment({paymentRequestId:saved.paymentRequestId,flowId:saved.flowId,
   now:()=>clock,wait:async ms=>{clock+=ms;},onPending:x=>pending.push(x),
   query:async()=>{times.push(clock);f.state.status=queries++<41?'payment-timeout':'payment-finalized';return paymentReport(await ledger.recover(id));}});
  assert.equal(result.outcome,'STOPPED');assert.equal(result.lastObservation.status,'payment-finalized');
  assert.ok(result.elapsedMs>600000);assert.equal(pending.length,1);assert.equal(pending[0].continuing,true);
  assert.equal(pending[0].paymentRequestId,saved.paymentRequestId);assert.equal(pending[0].flowId,saved.flowId);
  assert.equal(times.slice(1).every((time,index)=>time-times[index]>=15000),true);
  assert.equal(f.seen.filter(x=>x.name==='create_order').length,1);
  assert.equal(f.seen.filter(x=>x.name==='submit_payment').length,1);
 }finally{ledger.close();}
});

test('strict forwarded 30043 requires same unpaid order, fresh quote and both new approvals',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await quoteRejected(ledger,f),rejected=ledger.get(id),oldDetails=rejected.prepared.payment_details_id;
  await assert.rejects(ledger.prepare(id,now),/confirmation/);
  await assert.rejects(ledger.submit(id,now),/approval/);
  const stopped=await ledger.watch(id);
  assert.equal(stopped.outcome,'REPREPARATION_REQUIRED');
  const reconciled=ledger.get(id);
  assert.equal(reconciled.state,'ORDER_VERIFIED');assert.equal(reconciled.submissionAttempted,false);
  for(const field of ['prepared','preparedDigest','finalized'])assert.equal(reconciled[field],undefined,field);
  assert.equal(reconciled.approvals.SIGN,undefined);assert.equal(reconciled.approvals.SUBMIT,undefined);
  await ledger.prepare(id,now+1000);
  assert.notEqual(ledger.get(id).prepared.payment_details_id,oldDetails);
  await assert.rejects(ledger.signingRequest(id,now+1000),/approval/);
  approve(ledger,id,'SIGN',now+1000);await ledger.finalize(id,'0x'+'5'.repeat(130),now+1000);
  await assert.rejects(ledger.submit(id,now+1000),/approval/);
  approve(ledger,id,'SUBMIT',now+1000);await ledger.submit(id,now+1000);
  f.state.status='payment-finalized';await ledger.recover(id);
  assert.equal((await ledger.fulfill(id)).result.match,true);
  assert.equal(ledger.get(id).submissionAttempts,2);
  assert.equal(f.seen.filter(x=>x.name==='create_order').length,1);
  assert.equal(f.seen.filter(x=>x.name==='submit_payment').length,2);
  assert.equal(ledger.get(id).paymentRequestId,rejected.paymentRequestId);
  assert.equal(ledger.get(id).flowId,rejected.flowId);
 }finally{ledger.close();}
});

test('transaction evidence, progress, attribution changes and changed order prevent quote-rejection reset',async()=>{
 for(const [name,change,throws] of [
  ['query_payment',value=>{value.payment.tx_signature='0x'+'4'.repeat(64);},false],
  ['query_payment',value=>{value.status='payment-processing';value.payment.status=value.status;},false],
  ['query_payment',value=>{value.attribution_verified=false;},true],
  ['get_order',value=>{value.status='payment-processing';},true],
  ['get_order',value=>{value.cartmandate.contents.extra='Changed commitment';},true],
 ]){
  const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
  try{
   const id=await quoteRejected(ledger,f);
   f.state.mutate=(tool,value)=>{value=unpaid(tool,value);if(tool===name)change(value);return value;};
   if(throws)await assert.rejects(ledger.recover(id));else await ledger.recover(id);
   assert.notEqual(ledger.get(id).state,'ORDER_VERIFIED');
   await assert.rejects(ledger.prepare(id,now),/confirmation/);
   assert.equal(f.seen.filter(x=>x.name==='submit_payment').length,1);
   if(!throws||name==='get_order'&&ledger.get(id).quoteRejection?.recoveryBlocked){
    f.state.mutate=unpaid;await ledger.recover(id);
    assert.notEqual(ledger.get(id).state,'ORDER_VERIFIED');
   }
  }finally{ledger.close();}
 }
});

test('RPC30043, error text and unrecognized envelopes remain query-only even when payment-required is returned',async()=>{
 for(const response of [
  Object.assign(Error('HSP JSON-RPC error 30043: quote expired'),{code:30043,source:'JSON_RPC_ERROR'}),
  Error('Gateway code 30043: quote expired'),
  {data:{result:{code:30043,msg:'expired',data:null}}},
  {data:{code:'30043',msg:'expired',data:null}},
  {data:{code:10002,msg:'Unauthorized',data:null}},
 ]){
  const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
  try{
   const id=await toFinalizedMandate(ledger,f);approve(ledger,id,'SUBMIT',now);
   f.state.mutate=(name,value)=>{
    if(name==='submit_payment'){f.state.status='payment-required';if(response instanceof Error)throw response;return response;}
    return unpaid(name,value);
   };
   if(response instanceof Error)await assert.rejects(ledger.submit(id,now),/query only/);else await ledger.submit(id,now);
   f.state.mutate=unpaid;await ledger.recover(id);
   assert.notEqual(ledger.get(id).state,'ORDER_VERIFIED');
   await assert.rejects(ledger.prepare(id,now),/confirmation/);
   assert.equal(f.seen.filter(x=>x.name==='submit_payment').length,1);
  }finally{ledger.close();}
 }
});

test('a fresh preparation cannot reuse the rejected payment-details ID',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await quoteRejected(ledger,f),old=ledger.get(id).prepared.payment_details_id;
  await ledger.recover(id);
  f.state.mutate=(name,value)=>{value=unpaid(name,value);if(name==='prepare_payment'){value.payment_details_id=old;value.payment_mandate_contents.payment_details_id=old;}return value;};
  await assert.rejects(ledger.prepare(id,now+1000),/replace every rejected/);
  assert.equal(f.seen.filter(x=>x.name==='submit_payment').length,1);
 }finally{ledger.close();}
});

test('CLI startup failure returns saved IDs without connecting or exposing the signed mandate',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-query-startup-')),path=join(dir,'checkout.sqlite'),f=fixture(now);
 const ledger=new TaskCheckout(path,f.gateway);let saved;
 try{const id=await submitted(ledger,f);saved=ledger.get(id);}finally{ledger.close();}
 const previous=process.env.HSP_QA_READ_ONLY_CONFIRMED;
 try{
  // Controlled persisted LIVE-mode row; network remains explicitly disabled.
  const db=new DatabaseSync(path);saved.mode='LIVE_HSP_QA';
  db.prepare('UPDATE actionpay_checkout SET record=? WHERE id=?').run(JSON.stringify(saved),saved.id);db.close();
  const bytes=readFileSync(path);
  process.env.HSP_QA_READ_ONLY_CONFIRMED='0';
  for(const operation of ['query','watch']){
   const result=await run([operation,path,saved.id]);
   assert.equal(result.outcome,'QUERY_ERROR');assert.equal(result.paymentRequestId,saved.paymentRequestId);assert.equal(result.flowId,saved.flowId);
   assert.match(result.error.message,/allowlist/);
   const output=JSON.stringify(result);
   for(const secret of ['payment_mandate_json','eip712','fixture.user.authorization','5'.repeat(130)])assert.equal(output.includes(secret),false,secret);
  }
  assert.deepEqual(readFileSync(path),bytes);
  assert.equal(readSavedCheckout(path,saved.id).paymentRequestId,saved.paymentRequestId);
  const missing=join(dir,'missing.sqlite');assert.throws(()=>readSavedCheckout(missing,saved.id),/required/);assert.equal(existsSync(missing),false);
 }finally{if(previous===undefined)delete process.env.HSP_QA_READ_ONLY_CONFIRMED;else process.env.HSP_QA_READ_ONLY_CONFIRMED=previous;rmSync(dir,{recursive:true,force:true});}
});

test('CLI session limits are explicit and invalid limits fail before any connection',async()=>{
 for(const value of ['0','-1','0.1','abc','999999999999999999999']){
  await assert.rejects(run(['watch','unused.sqlite','saved-id','--session-minutes',value]),/positive integer/);
 }
});

test('order progress after rejection reconciliation blocks a new prepare request',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await quoteRejected(ledger,f);await ledger.recover(id);
  const count=f.seen.filter(x=>x.name==='prepare_payment').length;
  f.state.mutate=(name,value)=>{value=unpaid(name,value);if(name==='get_order')value.status='payment-processing';return value;};
  await assert.rejects(ledger.prepare(id,now+1000),/no longer unpaid/);
  assert.equal(f.seen.filter(x=>x.name==='prepare_payment').length,count);
  assert.equal(ledger.get(id).state,'PAYMENT_PENDING');
  assert.equal(summary(ledger.get(id)).orderObservation.status,'payment-processing');
  await assert.rejects(ledger.prepare(id,now+1000),/confirmation/);
 }finally{ledger.close();}
});

test('contradictory inner status and malformed reason cannot stop a watcher as safe or failed',async()=>{
 for(const change of [value=>{value.payment.status='payment-processing';},value=>{value.payment.status_reason={error:'failed'};}]){
  const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
  try{
   const id=await submitted(ledger,f);f.state.status='payment-safe';
   f.state.mutate=(name,value)=>{if(name==='query_payment')change(value);return value;};
   const result=await ledger.watch(id);
   assert.equal(result.outcome,'QUERY_ERROR');
   assert.notEqual(ledger.get(id).state,'PAYMENT_SAFE');
   await assert.rejects(ledger.fulfill(id),/final payment/);
  }finally{ledger.close();}
 }
});

test('reported raw token amounts require matching returned token metadata',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await submitted(ledger,f);f.state.status='payment-processing';
  let report=paymentReport(await ledger.recover(id));
  assert.equal(report.observedTokenAmounts.authorizationRaw,'20001');
  assert.equal(report.observedTokenAmounts.paidRaw,'20001');
  assert.equal(report.tokenTotalRaw,'20001');
  f.state.mutate=(name,value)=>{if(name==='query_payment')value.payment.token_address='0x'+'6'.repeat(40);return value;};
  report=paymentReport(await ledger.recover(id));
  assert.equal(report.observedTokenAmounts.tokenBindingVerified,false);
  assert.equal(report.observedTokenAmounts.authorizationRaw,null);
  assert.equal(report.observedTokenAmounts.paidRaw,null);
 }finally{ledger.close();}
});

test('a legacy row without reviewed fee terms cannot accept finality',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-legacy-fee-')),path=join(dir,'checkout.sqlite'),f=fixture(now),ledger=new TaskCheckout(path,f.gateway);
 try{
  const id=await submitted(ledger,f),saved=ledger.get(id);delete saved.orderFee;
  const db=new DatabaseSync(path);db.prepare('UPDATE actionpay_checkout SET record=? WHERE id=?').run(JSON.stringify(saved),id);db.close();
  f.state.status='payment-finalized';
  await assert.rejects(ledger.recover(id),/chain proof incomplete/);
  assert.notEqual(ledger.get(id).state,'FINALIZED');
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true});}
});

test('prepare validates a returned five-minute quote against the clock after its RPC',async t=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);let elapsed=0;
 t.mock.method(performance,'now',()=>elapsed);
 f.state.mutate=(name,value)=>{
  if(name==='prepare_payment'){elapsed=2000;value.quote_expires_at=new Date(now+302000).toISOString();}
  return value;
 };
 try{
  const id=await toPrepared(ledger,f);
  assert.equal(ledger.get(id).prepared.quote_expires_at,new Date(now+302000).toISOString());
 }finally{ledger.close();}
});

test('payment-required for a different attempt cannot reset the rejected quote',async()=>{
 const f=fixture(now),ledger=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await quoteRejected(ledger,f);
  f.state.mutate=(name,value)=>{value=unpaid(name,value);if(name==='query_payment')value.payment.request_id='other-attempt';return value;};
  await assert.rejects(ledger.recover(id),/different payment attempt/);
  assert.equal(ledger.get(id).state,'QUOTE_REJECTED');
  await assert.rejects(ledger.prepare(id,now),/confirmation/);
 }finally{ledger.close();}
});

test('two rejected attempts remain excluded after restart, including the older details ID',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-rejected-history-')),path=join(dir,'checkout.sqlite'),f=fixture(now);
 let ledger=new TaskCheckout(path,f.gateway);
 try{
  const id=await quoteRejected(ledger,f),first=ledger.get(id).prepared.payment_details_id;
  await ledger.recover(id);await ledger.prepare(id,now+1000);
  const second=ledger.get(id).prepared.payment_details_id;
  approve(ledger,id,'SIGN',now+1000);await ledger.finalize(id,'0x'+'5'.repeat(130),now+1000);approve(ledger,id,'SUBMIT',now+1000);
  f.state.mutate=(name,value)=>{
   if(name==='submit_payment'){f.state.status='payment-required';return {data:{code:30043,msg:'Expired again',data:null}};}
   return unpaid(name,value);
  };
  await ledger.submit(id,now+1000);f.state.mutate=unpaid;await ledger.recover(id);
  ledger.close();ledger=new TaskCheckout(path,f.gateway);
  assert.deepEqual(ledger.get(id).rejectedPaymentDetailsIds,[first,second]);
  f.state.mutate=(name,value)=>{
   value=unpaid(name,value);
   if(name==='prepare_payment'){value.payment_details_id=first;value.payment_mandate_contents.payment_details_id=first;}
   return value;
  };
  await assert.rejects(ledger.prepare(id,now+2000),/every rejected/);
  assert.equal(f.seen.filter(x=>x.name==='submit_payment').length,2);
  assert.equal(f.seen.filter(x=>x.name==='create_order').length,1);
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true});}
});
