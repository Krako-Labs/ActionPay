// Official HSP guide: query every 15s; safe/finalized/failed stop this polling session.
// At ten minutes report pending and continue. Only an explicit session limit pauses.
// This helper never submits or signs.
export const HSP_PAYMENT_STATUSES=Object.freeze(['payment-required','payment-submitted','payment-verified','payment-processing','payment-timeout','payment-included','payment-safe','payment-finalized','payment-failed']);
const known=new Set(HSP_PAYMENT_STATUSES),stop=new Set(['payment-safe','payment-finalized','payment-failed']);
const intervalMs=15000,pendingNoticeMs=600000;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const ensure=(condition,message)=>{if(!condition)throw Error(message);};
export function publicStatusText(value,limit=2000){
 if(typeof value!=='string')return undefined;
 return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'')
  .replace(/\b[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/g,'[redacted authorization]')
  .replace(/0x[0-9a-fA-F]{128,}/g,'[redacted signature]').slice(0,limit);
}
export async function pollPayment({paymentRequestId,flowId,query,onObservation=()=>{},onPending=()=>{},maxDurationMs,now=()=>performance.now(),wait=delay}){
 ensure(typeof paymentRequestId==='string'&&paymentRequestId.length>0&&typeof query==='function','Saved payment ID and query are required');
 ensure(maxDurationMs===undefined||(Number.isSafeInteger(maxDurationMs)&&maxDurationMs>=intervalMs),'Explicit session limit must be at least15seconds');
 const start=now();ensure(Number.isFinite(start),'Invalid polling clock');
 let attempts=0,lastObservation=null,lastClock=start,nextPendingNotice=pendingNoticeMs;
 function elapsed(){
  const current=now();ensure(Number.isFinite(current)&&current>=lastClock,'Polling clock moved backwards');
  lastClock=current;return current-start;
 }
 const result=(outcome,extra={})=>({outcome,paymentRequestId,flowId,attempts,elapsedMs:elapsed(),lastObservation,...extra});
 for(;;){
  if(maxDurationMs!==undefined&&attempts>0&&elapsed()>=maxDurationMs)return result('PENDING_CONFIRMATION',{sessionLimitMs:maxDurationMs,message:'Pending confirmation. This explicitly bounded session paused; resume with the same payment ID.'});
  let observation;
  try{
   attempts++;observation=await query();
   ensure(observation&&observation.paymentRequestId===paymentRequestId&&(!flowId||observation.flowId===flowId),'Queried payment IDs changed');
   ensure(typeof observation.status==='string'&&observation.status.length>0&&observation.status.length<=128&&!/[\u0000-\u001f\u007f]/.test(observation.status),'Invalid payment status');
  }catch(error){
   return result('QUERY_ERROR',{error:{message:publicStatusText(error?.message)||'Payment query unavailable',...(Number.isSafeInteger(error?.code)?{code:error.code}:{})},message:'Query paused. Preserve these IDs and resume later; do not create or submit another payment.'});
  }
  lastObservation={...observation,statusReason:publicStatusText(observation.statusReason)};
  if(!flowId&&typeof observation.flowId==='string')flowId=observation.flowId;
  await onObservation(lastObservation);
  if(!known.has(observation.status))return result('UNKNOWN_STATUS',{message:'Unrecognized payment status. Keep the original IDs and investigate or query again; no completion is inferred.'});
  if(stop.has(observation.status))return result('STOPPED');
  if(observation.status==='payment-required'&&observation.nextAction==='PREPARE_NEW_QUOTE')return result('REPREPARATION_REQUIRED',{message:'Confirmed quote rejection was reconciled. Obtain a fresh quote and separate signing/submission approvals; no retry was performed.'});
  if(elapsed()>=nextPendingNotice){
   await onPending(result('PENDING_CONFIRMATION',{continuing:true,message:'Pending confirmation. Keep these IDs; this session continues querying every15seconds.'}));
   nextPendingNotice=(Math.floor(elapsed()/pendingNoticeMs)+1)*pendingNoticeMs;
  }
  // A user-selected finite session may pause; the default keeps querying after10minutes.
  if(maxDurationMs!==undefined&&maxDurationMs-elapsed()<intervalMs)return result('PENDING_CONFIRMATION',{sessionLimitMs:maxDurationMs,message:'Pending confirmation. The next query would exceed this explicit session limit; resume with the same payment ID.'});
  const next=now()+intervalMs;
  do{const before=now();await wait(Math.max(1,Math.ceil(next-before)));ensure(now()>before,'Polling wait did not advance the clock');}while(now()<next);
 }
}
