import test from 'node:test';
import assert from 'node:assert/strict';
import {pollPayment,publicStatusText} from './hsp-payment-poll.mjs';
const ids={paymentRequestId:'payment-1',flowId:'flow-1'};
function setup(statuses){
 let clock=0,calls=0;const waits=[],observations=[];
 return {waits,observations,calls:()=>calls,options:{...ids,now:()=>clock,wait:async ms=>{waits.push(ms);clock+=ms;},onObservation:x=>observations.push(x),query:async()=>{
  const status=statuses[Math.min(calls++,statuses.length-1)];
  if(status instanceof Error)throw status;
  return {...ids,status,statusReason:status==='payment-failed'?'Insufficient token balance':undefined};
 }}};
}
test('polls only the saved payment every15s and stops at safe without claiming finality',async()=>{
 const f=setup(['payment-processing','payment-timeout','payment-included','payment-safe','payment-finalized']);
 const result=await pollPayment(f.options);
 assert.equal(result.outcome,'STOPPED');assert.equal(result.lastObservation.status,'payment-safe');
 assert.equal(result.attempts,4);assert.deepEqual(f.waits,[15000,15000,15000]);assert.equal(result.elapsedMs,45000);
});
test('finalized and failed stop, retaining the actual failure reason',async()=>{
 for(const status of ['payment-finalized','payment-failed']){
  const f=setup([status]),r=await pollPayment(f.options);
  assert.equal(r.outcome,'STOPPED');assert.equal(r.lastObservation.status,status);assert.equal(r.attempts,1);
  if(status==='payment-failed')assert.equal(r.lastObservation.statusReason,'Insufficient token balance');
  assert.deepEqual(f.waits,[]);
 }
});
test('an explicitly bounded ten-minute session pauses with resumable IDs',async()=>{
 const f=setup(['payment-timeout']),r=await pollPayment({...f.options,maxDurationMs:600000});
 assert.equal(r.outcome,'PENDING_CONFIRMATION');assert.equal(r.elapsedMs,600000);assert.equal(r.attempts,40);
 assert.equal(r.paymentRequestId,ids.paymentRequestId);assert.equal(r.flowId,ids.flowId);assert.equal(r.lastObservation.status,'payment-timeout');
 assert.equal(f.waits.every(ms=>ms===15000),true);
 const resumed=setup(['payment-finalized']);assert.equal((await pollPayment(resumed.options)).lastObservation.status,'payment-finalized');
});
test('unknown statuses and query errors pause without inventing completion or discarding IDs',async()=>{
 const unknown=await pollPayment(setup(['payment-delayed-new']).options);
 assert.equal(unknown.outcome,'UNKNOWN_STATUS');assert.equal(unknown.lastObservation.status,'payment-delayed-new');assert.equal(unknown.paymentRequestId,ids.paymentRequestId);
 const f=setup(['payment-processing',Object.assign(Error('HSP HTTP503'),{code:503})]),r=await pollPayment(f.options);
 assert.equal(r.outcome,'QUERY_ERROR');assert.equal(r.error.message,'HSP HTTP503');assert.equal(r.error.code,503);
 assert.equal(r.lastObservation.status,'payment-processing');assert.equal(r.paymentRequestId,ids.paymentRequestId);assert.equal(r.attempts,2);
});
test('a changed payment ID and malformed status are not accepted as observations',async()=>{
 for(const patch of [{paymentRequestId:'different'},{flowId:'different'},{status:{success:true}}]){
  const r=await pollPayment({...setup([]).options,query:async()=>({...ids,status:'payment-finalized',...patch})});
  assert.equal(r.outcome,'QUERY_ERROR');assert.equal(r.lastObservation,null);
 }
});
test('status reporting removes terminal controls and authorization or signature material',()=>{
 const jwt='a'.repeat(25)+'.'+'b'.repeat(25)+'.'+'c'.repeat(25);
 const result=publicStatusText('reason\u001b '+jwt+' 0x'+'1'.repeat(130));
 assert.doesNotMatch(result,/\u001b|a{25}|1{130}/);assert.match(result,/redacted/);
});

test('an early timer is waited out instead of polling before15s',async()=>{
 let clock=0,calls=0;const waits=[];
 const r=await pollPayment({...ids,now:()=>clock,wait:async ms=>{waits.push(ms);clock+=waits.length===1?ms-1:ms;},query:async()=>({...ids,status:++calls===1?'payment-processing':'payment-safe'})});
 assert.deepEqual(waits,[15000,1]);assert.equal(r.elapsedMs,15000);assert.equal(r.attempts,2);
});

test('default watch announces pending at10minutes and continues the same payment to finality',async()=>{
 const f=setup([...Array(41).fill('payment-processing'),'payment-finalized']),pending=[];
 const r=await pollPayment({...f.options,onPending:x=>pending.push(x)});
 assert.equal(pending.length,1);assert.equal(pending[0].elapsedMs,600000);assert.equal(pending[0].continuing,true);assert.equal(pending[0].paymentRequestId,ids.paymentRequestId);
 assert.equal(r.outcome,'STOPPED');assert.equal(r.lastObservation.status,'payment-finalized');assert.equal(r.elapsedMs,615000);assert.equal(r.attempts,42);
});

test('a verified local quote-rejection reconciliation pauses for a fresh approved quote',async()=>{
 const f=setup(['payment-required']);f.options.query=async()=>({...ids,status:'payment-required',nextAction:'PREPARE_NEW_QUOTE'});
 const r=await pollPayment(f.options);assert.equal(r.outcome,'REPREPARATION_REQUIRED');assert.equal(r.attempts,1);assert.deepEqual(f.waits,[]);
});
