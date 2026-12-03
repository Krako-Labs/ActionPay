import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,statSync,writeFileSync,symlinkSync,chmodSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TaskCheckout,decimalRaw,fixtureGateway} from './task-checkout.mjs';
import {fixture,approve,toPrepared,toFinalizedMandate,fixtureConfig} from './task-checkout-fixture.mjs';
const now=Date.parse('2026-12-03T00:00:00Z');
test('Fixed task checkout follows all separate approvals and preserves exact finalizer bytes',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toPrepared(l,f);
  await assert.rejects(()=>l.signingRequest(id,now),/approval/);
  approve(l,id,'SIGN',now);const typed=await l.signingRequest(id,now);
  assert.deepEqual(typed.eip712,f.state.prepared.eip712);
  await l.finalize(id,'0x'+'5'.repeat(130),now);
  await assert.rejects(l.submit(id,now),/submission approval/);
  approve(l,id,'SUBMIT',now);await l.submit(id,now);
  assert.equal(f.seen.find(x=>x.name==='submit_payment').args.payment_mandate_json,f.state.mandate);
  f.state.status='payment-safe';assert.equal((await l.recover(id)).state,'PAYMENT_SAFE');
  f.state.status='payment-finalized';const p=await l.recover(id);
  assert.equal(p.state,'FINALIZED');assert.equal(p.payment,'FIXTURE_FINALIZED');assert.equal(p.mode,'FIXTURE_ONLY');
  assert.deepEqual(f.seen.map(x=>x.name),['get_chain_config','create_order','get_order','get_chain_config','get_order','prepare_payment','finalize_payment','submit_payment','query_payment','query_payment']);
 }finally{l.close();}
});
test('stored cart must bind exact task, amount and single selected token',async()=>{
 for(const change of [v=>{v.cartmandate.contents.payment_request.details.display_items[0].label='Other data';},v=>{v.payment_amount.value='0.03';},v=>{v.method_data[0].pay_to='0x'+'6'.repeat(40);}]){
  const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);try{const p=l.create(f.input,now);approve(l,p.id,'RECIPIENT',now);await l.createOrder(p.id,now);f.state.mutate=(name,v)=>{if(name==='get_order')change(v);return v;};await assert.rejects(l.readOrder(p.id,now));assert.equal(l.get(p.id).state,'ORDER_CREATED');}finally{l.close();}
 }
});
test('quote rejects changed token, extra typed fields, over-budget amount and wrong payer',async()=>{
 for(const change of [v=>{v.payment_payload.accepted.asset='0x'+'6'.repeat(40);},v=>{v.eip712.message.extra='approve-all';},v=>{v.token_total_raw='999999';},v=>{v.payer='0x'+'6'.repeat(40);}]){
  const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);f.state.mutate=(name,v)=>{if(name==='prepare_payment')change(v);return v;};
  try{await assert.rejects(toPrepared(l,f));assert.equal(f.seen.some(x=>x.name==='finalize_payment'),false);}finally{l.close();}
 }
});
test('new quote revokes sign consent; expired task cart rejects signing and submitting',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);try{const id=await toPrepared(l,f);approve(l,id,'SIGN',now);await l.prepare(id,now+1000);await assert.rejects(()=>l.signingRequest(id,now+1000),/approval/);approve(l,id,'SIGN',now+1000);await assert.rejects(()=>l.signingRequest(id,now+900000),/expired/);}finally{l.close();}
});
test('lost submit response survives restart, never resubmits, and timeout remains recoverable',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-purchase-')),path=join(dir,'purchase.sqlite'),f=fixture(now);let l=new TaskCheckout(path,f.gateway);
 try{const id=await toFinalizedMandate(l,f);approve(l,id,'SUBMIT',now);f.state.submitError=true;await assert.rejects(l.submit(id,now),/query only/);l.close();l=new TaskCheckout(path,f.gateway);
  await assert.rejects(l.submit(id,now),/approval/);assert.equal(f.seen.filter(x=>x.name==='submit_payment').length,1);
  f.state.status='payment-timeout';assert.equal((await l.recover(id)).state,'PAYMENT_TIMEOUT');
  f.state.status='payment-finalized';assert.equal((await l.recover(id)).payment,'FIXTURE_FINALIZED');
 }finally{l.close();rmSync(dir,{recursive:true,force:true});}
});
test('two ledger connections cannot reserve a second submission',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-concurrent-')),path=join(dir,'purchase.sqlite'),f=fixture(now),a=new TaskCheckout(path,f.gateway),b=new TaskCheckout(path,f.gateway);
 try{const id=await toFinalizedMandate(a,f);approve(a,id,'SUBMIT',now);const outcomes=await Promise.allSettled([a.submit(id,now),b.submit(id,now)]);assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);assert.equal(f.seen.filter(x=>x.name==='submit_payment').length,1);}finally{a.close();b.close();rmSync(dir,{recursive:true,force:true});}
});
test('finality rejects missing optional fields, attribution mismatch, wrong amount or receipt replay',async()=>{
 for(const change of [v=>{delete v.payment.amount;},v=>{v.attribution_verified=false;},v=>{v.payment.pay_amount='0.020002';},v=>{v.payment.content_id='other-order';},v=>{v.payment.request_id='other-submission';},v=>{delete v.payment.tx_signature;}]){
  const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);try{const id=await toFinalizedMandate(l,f);approve(l,id,'SUBMIT',now);await l.submit(id,now);f.state.status='payment-finalized';f.state.mutate=(name,v)=>{if(name==='query_payment')change(v);return v;};await assert.rejects(l.recover(id));assert.notEqual(l.get(id).state,'FINALIZED');}finally{l.close();}
 }
});
test('lost order response recovers by saved payment ID without creating another order',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);try{const p=l.create(f.input,now);approve(l,p.id,'RECIPIENT',now);f.state.createError=true;await assert.rejects(l.createOrder(p.id,now),/unknown/);const r=await l.recover(p.id);assert.equal(r.state,'ORDER_VERIFIED');assert.equal(f.seen.filter(x=>x.name==='create_order').length,1);}finally{l.close();}
});
test('gateway identity cannot be supplied by browser JSON and decimal amounts stay exact',()=>{
 assert.throws(()=>new TaskCheckout(':memory:',{mode:'LIVE_HSP_QA',call:()=>{}}),/Service-owned/);
 assert.equal(decimalRaw('9007199254740993.000001',6),9007199254740993000001n);
 for(const x of ['2e-2','NaN','-0.01','0.0000001'])assert.throws(()=>decimalRaw(x,6));
 const f=fixture(now),g=fixtureGateway(async()=>({mode:'LIVE_HSP_QA'}),fixtureConfig),l=new TaskCheckout(':memory:',g);try{assert.equal(l.create(f.input,now).mode,'FIXTURE_ONLY');}finally{l.close();}
});

test('lost preparation and finalization are reconciled before a fresh separately approved quote',async()=>{
 for(const stage of ['prepare_payment','finalize_payment']){
  const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
  try{
   let id;
   if(stage==='prepare_payment'){
    const p=l.create(f.input,now);id=p.id;approve(l,id,'RECIPIENT',now);await l.createOrder(id,now);await l.readOrder(id,now);approve(l,id,'PAYER',now);
    f.state.mutate=(name,v)=>{if(name===stage)throw Error('lost response');return v;};
    await assert.rejects(l.prepare(id,now),/lost response/);
   }else{
    id=await toPrepared(l,f);approve(l,id,'SIGN',now);
    f.state.mutate=(name,v)=>{if(name===stage)throw Error('lost response');return v;};
    await assert.rejects(l.finalize(id,'0x'+'5'.repeat(130),now),/lost response/);
   }
   f.state.mutate=null;
   assert.equal((await l.recover(id)).state,'ORDER_VERIFIED');
   await l.prepare(id,now+1000);
   await assert.rejects(()=>l.signingRequest(id,now+1000),/approval/);
   assert.equal(f.seen.some(x=>x.name==='submit_payment'),false);
  }finally{l.close();}
 }
});
test('persistent authorization database and WAL require a private directory and regular files',()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-private-')),path=join(dir,'private.sqlite'),f=fixture(now);
 try{
  const l=new TaskCheckout(path,f.gateway);
  try{l.create(f.input,now);for(const name of [path,path+'-wal',path+'-shm'])assert.equal(statSync(name).mode&0o077,0);}finally{l.close();}
  chmodSync(dir,0o755);assert.throws(()=>new TaskCheckout(path,f.gateway),/private directory/);chmodSync(dir,0o700);
  const other=join(dir,'other.sqlite'),link=join(dir,'link.sqlite');writeFileSync(other,'');symlinkSync(other,link);assert.throws(()=>new TaskCheckout(link,f.gateway),/regular file/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('accepted quote hint is not substituted for the authoritative authorization amount',async()=>{
 for(const hint of ['0','20000']){
  const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
  f.state.mutate=(name,v)=>{if(name==='prepare_payment'){v.payment_payload.accepted.amount=hint;v.payment_mandate_contents.payment_response.details.payment_payload=Buffer.from(JSON.stringify(v.payment_payload)).toString('base64');}return v;};
  try{const id=await toPrepared(l,f);assert.equal(l.get(id).prepared.token_total_raw,'20001');assert.equal(l.get(id).prepared.payment_payload.payload.authorization.value,'20001');}finally{l.close();}
 }
});
test('one finalized transaction cannot credit two distinct task purchases',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-tx-')),path=join(dir,'purchase.sqlite'),f=fixture(now),g=fixture(now),a=new TaskCheckout(path,f.gateway),b=new TaskCheckout(path,g.gateway);
 try{
  const one=await toFinalizedMandate(a,f);approve(a,one,'SUBMIT',now);await a.submit(one,now);f.state.status='payment-finalized';await a.recover(one);
  const two=await toFinalizedMandate(b,g);approve(b,two,'SUBMIT',now);await b.submit(two,now);g.state.status='payment-finalized';
  await assert.rejects(b.recover(two),/UNIQUE/);assert.notEqual(b.get(two).state,'FINALIZED');
 }finally{a.close();b.close();rmSync(dir,{recursive:true,force:true});}
});

test('gateway token configuration is read again before a write and changes block the order',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const p=l.create(f.input,now);approve(l,p.id,'RECIPIENT',now);
  f.state.mutate=(name,v)=>{if(name==='get_chain_config')v.tokens[0].address='0x'+'7'.repeat(40);return v;};
  await assert.rejects(l.createOrder(p.id,now),/configuration changed/);
  assert.equal(l.get(p.id).state,'AWAITING_RECIPIENT_CONFIRMATION');
  assert.equal(f.seen.filter(x=>x.name==='create_order').length,0);
 }finally{l.close();}
});

test('task checkout computes all commitments and fulfills one real file read after finality',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toFinalizedMandate(l,f),p=l.get(id);
  assert.match(p.contentId,/^actionpay-[0-9a-f]{64}$/);assert.match(p.expectedHash,/^[0-9a-f]{64}$/);
  assert.equal(p.cart.contents.id,p.contentId);assert.equal(p.cart.contents.payment_request.details.total.amount.value,'0.02');
  await assert.rejects(l.fulfill(id),/final payment/);
  approve(l,id,'SUBMIT',now);await l.submit(id,now);f.state.status='payment-safe';await l.recover(id);
  await assert.rejects(l.fulfill(id),/final payment/);
  f.state.status='payment-finalized';await l.recover(id);
  const done=await l.fulfill(id);assert.equal(done.state,'FULFILLED');assert.equal(done.result.match,true);
  assert.equal(done.result.payment,'FIXTURE_HSP_SCHEMA');assert.ok(done.result.bytes>0);
  assert.deepEqual((await l.fulfill(id)).result,done.result);
 }finally{l.close();}
});
test('checkout rejects unsupported tasks, missing parties, invalid budgets and missing confirmation',async()=>{
 for(const change of [x=>{x.task='EXECUTE_SHELL';},x=>{delete x.payer;},x=>{x.payTo='0x'+'0'.repeat(40);},x=>{x.maxTokenRaw='0';}]){
  const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
  try{change(f.input);assert.throws(()=>l.create(f.input,now));assert.equal(f.seen.length,0);}finally{l.close();}
 }
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{const p=l.create(f.input,now);await assert.rejects(l.createOrder(p.id,now),/confirmation/);assert.equal(f.seen.length,0);}finally{l.close();}
});
test('fulfillment rechecks current stored cart and refuses tampering after payment confirmation',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toFinalizedMandate(l,f);approve(l,id,'SUBMIT',now);await l.submit(id,now);
  f.state.status='payment-finalized';await l.recover(id);
  f.state.mutate=(name,value)=>{if(name==='get_order')value.cartmandate.contents.payment_request.details.display_items[0].label='Other task';return value;};
  await assert.rejects(l.fulfill(id),/settlement check held/);assert.equal(l.get(id).state,'FINALIZED');
 }finally{l.close();}
});
test('fulfilled task survives checkout restart without another file execution or payment call',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'actionpay-checkout-restart-')),path=join(dir,'checkout.sqlite'),f=fixture(now);let l=new TaskCheckout(path,f.gateway);
 try{
  const id=await toFinalizedMandate(l,f);approve(l,id,'SUBMIT',now);await l.submit(id,now);f.state.status='payment-finalized';await l.recover(id);
  const first=await l.fulfill(id);const calls=f.seen.length;l.close();l=new TaskCheckout(path,f.gateway);
  const after=await l.fulfill(id);assert.deepEqual(after.result,first.result);assert.equal(f.seen.length,calls);
 }finally{l.close();rmSync(dir,{recursive:true,force:true});}
});

test('signing checks the exact configured-token raw balance before exporting typed data',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toPrepared(l,f);
  await assert.rejects(l.signingRequest(id,now),/approval/);
  assert.equal(f.balanceSeen.length,0);
  approve(l,id,'SIGN',now);
  for(const balance of ['0','20000']){
   f.state.balanceRaw=balance;
   await assert.rejects(l.signingRequest(id,now),/Insufficient configured token/);
   assert.equal(l.get(id).state,'AWAITING_SIGNATURE');
  }
  f.state.balanceRaw='20001';
  const request=await l.signingRequest(id,now);
  assert.equal(request.balance.source,'FIXTURE_ONLY');
  assert.equal(request.balance.balanceRaw,'20001');
  assert.deepEqual(request.eip712,f.state.prepared.eip712);
  assert.equal(f.balanceSeen.some(x=>x.method==='eth_getBalance'),false);
  assert.equal(f.seen.some(x=>x.name==='finalize_payment'||x.name==='submit_payment'),false);
 }finally{l.close();}
});

test('balance outages and mismatched source, chain, token, payer or amount block signing',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toPrepared(l,f);approve(l,id,'SIGN',now);
  f.state.balanceError=true;
  await assert.rejects(l.signingRequest(id,now),/balance RPC unavailable/);
  f.state.balanceError=false;
  for(const mutation of [
   b=>{b.source='QA_RPC_READ_ONLY';},b=>{b.chainId=177;},
   b=>{b.tokenAddress='0x'+'6'.repeat(40);},b=>{b.payer='0x'+'6'.repeat(40);},
   b=>{b.balanceRaw='2e4';},b=>{b.balanceRaw=(2n**256n).toString();},
  ]){
   f.state.balanceMutate=b=>{mutation(b);return b;};
   await assert.rejects(l.signingRequest(id,now),/balance/);
  }
  assert.equal(l.get(id).state,'AWAITING_SIGNATURE');
 }finally{l.close();}
});

test('a new quote during the balance read invalidates the pending signing request',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toPrepared(l,f);approve(l,id,'SIGN',now);
  f.state.balanceMutate=async b=>{f.state.balanceMutate=null;await l.prepare(id,now+1000);return b;};
  await assert.rejects(l.signingRequest(id,now),/changed during balance check/);
  assert.equal(l.get(id).approvals.SIGN,undefined);
  assert.equal(f.seen.some(x=>x.name==='finalize_payment'),false);
 }finally{l.close();}
});

test('quote expiry during the balance read blocks export even if the balance is sufficient',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toPrepared(l,f);approve(l,id,'SIGN',now);
  f.state.balanceMutate=async b=>{await new Promise(resolve=>setTimeout(resolve,15));return b;};
  await assert.rejects(l.signingRequest(id,now+299995),/expired/);
  assert.equal(l.get(id).state,'AWAITING_SIGNATURE');
 }finally{l.close();}
});

test('finalization checks funding again after a signing request was exported',async()=>{
 const f=fixture(now),l=new TaskCheckout(':memory:',f.gateway);
 try{
  const id=await toPrepared(l,f);approve(l,id,'SIGN',now);
  await l.signingRequest(id,now);
  f.state.balanceRaw='0';
  await assert.rejects(l.finalize(id,'0x'+'5'.repeat(130),now),/Insufficient configured token/);
  assert.equal(f.seen.some(x=>x.name==='finalize_payment'),false);
  assert.equal(l.get(id).state,'AWAITING_SIGNATURE');
 }finally{l.close();}
});
