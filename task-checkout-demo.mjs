import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {TaskCheckout} from './task-checkout.mjs';
import {fixture,approve} from './task-checkout-fixture.mjs';

export async function runDemo(){
 const dir=mkdtempSync(join(tmpdir(),'actionpay-checkout-demo-')),path=join(dir,'checkout.sqlite'),f=fixture();
 let ledger=new TaskCheckout(path,f.gateway);
 const states=[];
 try{
  const p=ledger.create(f.input,f.now),id=p.id;states.push(p.state);
  approve(ledger,id,'RECIPIENT',f.now);states.push((await ledger.createOrder(id,f.now)).state);
  states.push((await ledger.readOrder(id,f.now)).state);approve(ledger,id,'PAYER',f.now);
  states.push((await ledger.prepare(id,f.now)).state);approve(ledger,id,'SIGN',f.now);
  const signingRequest=await ledger.signingRequest(id,f.now);
  const exactTypedData=JSON.stringify(signingRequest.eip712)===JSON.stringify(f.state.prepared.eip712);
  states.push((await ledger.finalize(id,'0x'+'5'.repeat(130),f.now)).state);
  approve(ledger,id,'SUBMIT',f.now);states.push((await ledger.submit(id,f.now)).state);
  const exactMandate=f.seen.find(x=>x.name==='submit_payment').args.payment_mandate_json===f.state.mandate;
  f.state.status='payment-safe';states.push((await ledger.recover(id)).state);
  let blockedBeforeFinality=false;try{await ledger.fulfill(id);}catch{blockedBeforeFinality=true;}
  f.state.status='payment-timeout';states.push((await ledger.recover(id)).state);
  f.state.status='payment-finalized';states.push((await ledger.recover(id)).state);
  const executed=await ledger.fulfill(id);states.push(executed.state);
  ledger.close();ledger=new TaskCheckout(path,f.gateway);
  const callsBefore=f.seen.length,recovered=await ledger.fulfill(id);
  return {mode:'FIXTURE_HSP_PROTOCOL_REAL_FIXED_FILE_TASK',states,exactTypedData,exactMandate,blockedBeforeFinality,
   orderId:id,taskContentId:p.contentId,task:'VERIFY_PROJECT_ARTIFACT',actualFile:'core.mjs',
   taskMatch:executed.result.match,bytesRead:executed.result.bytes,resultDigest:executed.result.digest,
   recoveredSameResult:JSON.stringify(recovered.result)===JSON.stringify(executed.result),
   noGatewayCallsOnResultRecovery:f.seen.length===callsBefore,
   fixtureCreateCount:f.seen.filter(x=>x.name==='create_order').length,
   fixtureSubmitCount:f.seen.filter(x=>x.name==='submit_payment').length,
   liveNetworkCalls:0,realPayments:0,
   limit:'Protocol fixture, including mock wallet signature and synthetic finalized receipt. Only the fixed local file read is real.'};
 }finally{ledger.close();rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)console.log(JSON.stringify(await runDemo(),null,2));
