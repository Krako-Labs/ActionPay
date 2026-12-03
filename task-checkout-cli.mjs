import {readFileSync,writeFileSync,mkdirSync,lstatSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {publicStatusText} from './hsp-payment-poll.mjs';
import {TaskCheckout,openQaGateway,offlineQaGateway,paymentReport,readSavedCheckout} from './task-checkout.mjs';

export function summary(p){
 return {id:p.id,mode:p.mode,state:p.state,payment:p.payment,task:'VERIFY_PROJECT_ARTIFACT',artifact:'core.mjs',
  expectedHash:p.expectedHash,contentId:p.contentId,recipient:p.payTo,payer:p.payer,usdPrice:p.usdPrice,
  chainId:p.token.chain_id,token:p.token.address,maxTokenRaw:p.maxTokenRaw,
  flowId:p.flowId,paymentRequestId:p.paymentRequestId,tokenTotalRaw:p.prepared?.token_total_raw,
  quoteExpiresAt:p.prepared?.quote_expires_at,txHash:p.receipt?.payment?.tx_signature,resultDigest:p.resultDigest,
  feeTreatment:p.orderFee??null,orderObservation:p.orderObservation??null,submissionAttempts:p.submissionAttempts??0,submissionError:p.submissionError??null,reportedPayment:paymentReport(p)};
}
function queryFailure(saved,error){
 return {outcome:'QUERY_ERROR',mode:saved.mode,source:'SAVED_LOCAL_STATE',paymentRequestId:saved.paymentRequestId,flowId:saved.flowId??null,
  lastObservation:paymentReport(saved),error:{message:publicStatusText(error?.message)||'Payment query unavailable',...(Number.isSafeInteger(error?.code)?{code:error.code}:{})},
  message:'Keep these IDs and resume the same payment query. No replacement order or resubmission was made.'};
}
const commands=new Set(['new','status','review','confirm','create-order','read-order','prepare','signing-request','finalize','submit','query','watch','fulfill']);
function readJson(path){
 if(lstatSync(path).size>200000)throw Error('Input file too large');
 try{return JSON.parse(readFileSync(path,'utf8'));}catch{throw Error('Input must be a JSON file');}
}
export async function run(args,emit=()=>{}){
 const [operation,path,id,extra,last,...rest]=args;
 if(!commands.has(operation)||!path||path===':memory:'||!id||rest.length)throw Error('Usage: node task-checkout-cli.mjs OP DATABASE ID_OR_TERMS_JSON [STAGE_OR_FILE] [APPROVAL_DIGEST]');
 const counts={new:3,status:3,review:4,confirm:5,'create-order':3,'read-order':3,prepare:3,'signing-request':4,finalize:4,submit:3,query:3,watch:3,fulfill:3};
 let maxDurationMs;
 if(operation==='watch'&&args.length===5&&extra==='--session-minutes'){
  if(!/^[1-9]\d*$/.test(last)||!Number.isSafeInteger(Number(last)*60000))throw Error('Session minutes must be a positive integer');
  maxDurationMs=Number(last)*60000;
 }else if(args.length!==counts[operation])throw Error('Wrong argument count for '+operation);
 const saved=['query','watch'].includes(operation)?readSavedCheckout(path,id):null;
 if(saved&&saved.mode!=='LIVE_HSP_QA')return queryFailure(saved,Error('Fixture checkout cannot use the live Gateway'));
 const directory=dirname(resolve(path));mkdirSync(directory,{recursive:true,mode:0o700});
 const network=new Set(['new','create-order','read-order','prepare','signing-request','finalize','submit','query','watch','fulfill']);
 let gateway;
 try{gateway=network.has(operation)?await openQaGateway():offlineQaGateway();}
 catch(error){if(saved)return queryFailure(saved,error);throw error;}
 const ledger=new TaskCheckout(path,gateway);
 try{
  if(operation==='new'){
   const terms=readJson(id);
   if(!terms||typeof terms!=='object'||Array.isArray(terms)||Object.keys(terms).some(k=>!['payTo','payer','maxTokenRaw','task'].includes(k)))throw Error('Only recipient, payer, raw token budget and fixed task are accepted');
   return summary(ledger.create(terms));
  }
  if(operation==='status')return summary(ledger.get(id));
  if(operation==='review')return ledger.review(id,extra);
  if(operation==='confirm')return summary(ledger.confirm(id,extra,last));
  if(operation==='create-order')return summary(await ledger.createOrder(id));
  if(operation==='read-order')return summary(await ledger.readOrder(id));
  if(operation==='prepare')return summary(await ledger.prepare(id));
  if(operation==='signing-request'){
   const request=await ledger.signingRequest(id);
   const parent=lstatSync(dirname(resolve(extra)));
   if(!parent.isDirectory()||(parent.mode&0o077)!==0)throw Error('Signing export requires a private directory');
   writeFileSync(extra,JSON.stringify(request,null,2),{mode:0o600,flag:'wx'});
   return {id,exported:extra,mode:request.review.mode,approval:request.review.approvalDigest,
    note:'Exact Gateway EIP-712 request exported. Wallet signing has not run.'};
  }
  if(operation==='finalize'){
   const value=readJson(extra);
   if(typeof value?.signature!=='string')throw Error('Wallet signature JSON required');
   return summary(await ledger.finalize(id,value.signature));
  }
  if(operation==='submit')return summary(await ledger.submit(id));
  if(operation==='query'){try{return summary(await ledger.recover(id));}catch(error){return queryFailure(ledger.get(id),error);}}
  if(operation==='watch'){try{return await ledger.watch(id,{maxDurationMs,onObservation:value=>emit({event:'payment-query',...value}),onPending:value=>emit({event:'payment-pending',...value})});}catch(error){return queryFailure(ledger.get(id),error);}}
  return await ledger.fulfill(id);
 }finally{ledger.close();}
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 try{console.log(JSON.stringify(await run(process.argv.slice(2),value=>console.log(JSON.stringify(value))),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
