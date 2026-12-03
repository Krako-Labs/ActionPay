// HSP protocol pattern adapted from the independently developed contest ProofWatch implementation.
// Task catalog, commitments and fulfillment are ActionPay-specific. No upstream product code imported.
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {chmodSync,closeSync,existsSync,lstatSync,openSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {expectedArtifactHash} from './artifact-task.mjs';
import {taskContentId,cartDigest} from './hsp-settlement.mjs';
import {createHspTaskService,createFixtureTaskService} from './settled-task.mjs';
import {validate} from './hsp-readiness.mjs';
import {hspRpcResult} from './hsp-rpc-response.mjs';
import {readQaTokenBalance} from './qa-token-balance.mjs';
import {HSP_PAYMENT_STATUSES,pollPayment,publicStatusText} from './hsp-payment-poll.mjs';
import {gatewaySubmissionError} from './hsp-gateway-result.mjs';

const endpoint='https://mcp-qa.hashkeymerchant.com/';
const nativeFetch=globalThis.fetch.bind(globalThis);
const adapters=new WeakMap();
const clone=x=>JSON.parse(JSON.stringify(x));
const sorted=x=>Array.isArray(x)?x.map(sorted):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;
export const canonical=x=>JSON.stringify(sorted(x));
const hash=x=>createHash('sha256').update(canonical(x)).digest('hex');
const ensure=(ok,message)=>{if(!ok)throw Error(message);};
const address=x=>typeof x==='string'&&/^0x[0-9a-f]{40}$/i.test(x)&&!/^0x0{40}$/i.test(x);
const same=(a,b)=>address(a)&&address(b)&&a.toLowerCase()===b.toLowerCase();
const identifier=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x);
const raw=x=>{ensure(typeof x==='string'&&/^[1-9]\d{0,77}$/.test(x),'Invalid raw amount');return BigInt(x);};
export function decimalRaw(x,d){
 ensure(Number.isSafeInteger(d)&&d>=0&&d<=18&&typeof x==='string'&&x.length<=100&&/^(0|[1-9]\d*)(\.\d+)?$/.test(x),'Invalid decimal amount');
 const [a,b='']=x.split('.');ensure(b.length<=d,'Excess decimal precision');return BigInt(a)*10n**BigInt(d)+BigInt(b.padEnd(d,'0')||'0');
}
function register(call,config,mode,readBalance){const gateway=Object.freeze({mode});adapters.set(gateway,{call,config:clone(config),mode,readBalance});return gateway;}
export function fixtureGateway(call,config,readBalance=async()=>{throw Error('Fixture token balance reader required');}){ensure(typeof call==='function'&&typeof readBalance==='function','Fixture callbacks required');return register(call,config,'FIXTURE_ONLY',readBalance);}
export function offlineQaGateway(){return register(async()=>{throw Error('Read-only local view cannot call HSP');},{},'LIVE_HSP_QA');}
function body(r){ensure(r&&!r.isError,'HSP tool failed');const v=r.structuredContent??JSON.parse(r.content.find(x=>x.type==='text').text);ensure(v&&typeof v==='object'&&!Array.isArray(v),'Malformed HSP body');return v;}
export async function openQaGateway(){
 ensure(process.env.HSP_QA_READ_ONLY_CONFIRMED==='1','Verify official QA allowlist and egress first');
 let session,id=0;
 async function rpc(method,params,notification=false){
  const requestId=notification?undefined:++id,headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream'};
  if(session)headers['Mcp-Session-Id']=session;if(method!=='initialize')headers['MCP-Protocol-Version']='2025-03-26';
  const r=await nativeFetch(endpoint,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',method,params,...(notification?{}:{id:requestId})}),redirect:'error',signal:AbortSignal.timeout(15000)});
  ensure(r.ok,'HSP HTTP '+r.status);session=r.headers.get('mcp-session-id')||session;const value=await r.text();ensure(value.length<2000000,'HSP response too large');if(notification)return;
  return hspRpcResult(value,requestId);
 }
 const init=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'actionpay-checkout',version:'1.0'}});
 ensure(init.protocolVersion==='2025-03-26','Unreviewed MCP protocol');await rpc('notifications/initialized',{},true);
 const tools=await rpc('tools/list',{}),config=body(await rpc('tools/call',{name:'get_chain_config',arguments:{}}));validate(tools.tools,config);
 for(const name of ['create_order','get_order','prepare_payment','finalize_payment','submit_payment','query_payment'])ensure(tools.tools.filter(t=>t.name===name&&t.outputSchema?.type==='object').length===1,'Missing output schema');
 return register(async(name,args)=>body(await rpc('tools/call',{name,arguments:args})),config,'LIVE_HSP_QA',readQaTokenBalance);
}
function token(config){
 const n=config?.networks?.filter(x=>x.chain_id===133&&x.is_testnet===true&&x.name==='hashkey-testnet')||[];
 const t=config?.tokens?.filter(x=>x.chain_id===133&&x.symbol==='USDC'&&x.decimals===6&&x.payment_protocol==='eip3009'&&x.is_stablecoin===true)||[];
 ensure(n.length===1&&t.length===1&&address(t[0].address),'Single QA USDC configuration required');return {...t[0],network:n[0].name};
}
function sameToken(a,b){
 return same(a.address,b.address)&&['chain_id','symbol','name','version','decimals','payment_protocol','network'].every(k=>a[k]===b[k]);
}
function fresh(p,now){ensure(Number.isSafeInteger(now)&&now>=p.createdAt&&now<p.expiresAt,'Task cart expired');}
function review(p,stage){
 const s={project:'ActionPay',mode:p.mode,stage,id:p.id,taskDigest:p.taskDigest,contentId:p.contentId,task:'VERIFY_PROJECT_ARTIFACT',artifact:'core.mjs',expectedHash:p.expectedHash,merchant:p.merchant,recipient:p.payTo,payer:p.payer,usdPrice:p.usdPrice,chainId:p.token.chain_id,token:p.token.address,protocol:p.token.payment_protocol,maxTokenRaw:p.maxTokenRaw};
 if(['SIGN','SUBMIT'].includes(stage))Object.assign(s,{flowId:p.flowId,paymentRequestId:p.paymentRequestId,tokenTotalRaw:p.prepared?.token_total_raw,quoteExpiresAt:p.prepared?.quote_expires_at,preparedDigest:p.preparedDigest,feeTreatment:p.orderFee??null});
 if(stage==='SUBMIT')s.mandateDigest=p.finalized?hash(p.finalized.payment_mandate_json):null;
 return {...s,approvalDigest:hash(s)};
}
function validateOrder(o,p){
 ensure(o?.merchant_name===p.merchant&&o.payment_request_id===p.paymentRequestId&&o.cart_mandate_id===p.contentId,'Order identity mismatch');
 const c=o.cartmandate?.contents;
 ensure(c&&c.id===p.contentId&&canonical(c.payment_request)===canonical(p.cart.contents.payment_request)&&c.cart_expiry===p.cart.contents.cart_expiry,'Stored cart differs from approved task');
 ensure(Array.isArray(o.method_data)&&o.method_data.length===1,'Ambiguous payment method');const m=o.method_data[0]?.data||o.method_data[0];
 ensure(m.chain_id===p.token.chain_id&&m.network===p.token.network&&same(m.contract_address,p.token.address)&&same(m.pay_to,p.payTo)&&m.coin===p.token.symbol,'Order token/recipient mismatch');
 ensure(o.payment_amount?.currency==='USD'&&decimalRaw(o.payment_amount.value,2)===decimalRaw(p.usdPrice,2),'Order price mismatch');
 const fees=o.gas_fee_configs?.filter(x=>x.network===p.token.network)||[];
 ensure(fees.length===1&&typeof fees[0].gas_fee_advanced==='boolean','Selected network gas treatment unavailable or ambiguous');
 decimalRaw(o.base_fee,18);
 return {storedCartDigest:cartDigest(o.cartmandate),orderFee:{network:p.token.network,gasFeeAdvanced:fees[0].gas_fee_advanced,baseFeeUsd:o.base_fee,
  treatment:fees[0].gas_fee_advanced?'PLATFORM_ADVANCES_NETWORK_FEE':'NETWORK_FEE_INCLUDED_IN_TOKEN_AUTHORIZATION'}};
}
function validatePrepared(v,p,now){
 ensure(v?.payment_request_id===p.paymentRequestId&&same(v.pay_to,p.payTo)&&same(v.payer,p.payer)&&identifier(v.payment_details_id),'Prepared identity mismatch');
 const rejectedIds=p.rejectedPaymentDetailsIds??[];
 ensure(Array.isArray(rejectedIds)&&rejectedIds.every(identifier),'Invalid rejected payment-details history');
 ensure(!rejectedIds.includes(v.payment_details_id)&&(!p.lastQuoteRejection||v.payment_details_id!==p.lastQuoteRejection.paymentDetailsId),'Fresh preparation must replace every rejected payment-details ID');
 ensure(raw(v.token_total_raw)<=raw(p.maxTokenRaw),'Quote exceeds token budget');const expiry=Date.parse(v.quote_expires_at);ensure(Number.isFinite(expiry)&&expiry>now&&expiry<=now+301000,'Invalid or expired quote');
 ensure(typeof v.cart_hash==='string'&&/^[a-f0-9]{64}$/i.test(v.cart_hash),'Invalid returned cart hash');
 const x=v.payment_payload,accepted=x?.accepted,a=x?.payload?.authorization,e=v.eip712;
 ensure(x?.x402Version===2&&accepted?.scheme==='exact'&&accepted.network==='eip155:'+p.token.chain_id&&same(accepted.asset,p.token.address)&&same(accepted.payTo,p.payTo)&&accepted.extra?.protocol==='eip3009'&&typeof accepted.amount==='string'&&/^(0|[1-9]\d{0,77})$/.test(accepted.amount)&&BigInt(accepted.amount)<=raw(v.token_total_raw),'Prepared x402 terms mismatch');
 ensure(x.payload.signature===''&&same(a?.from,p.payer)&&same(a?.to,p.payTo)&&String(a?.value)===v.token_total_raw,'Prepared authorization mismatch');
 ensure(/^\d+$/.test(String(a.validAfter))&&/^\d+$/.test(String(a.validBefore))&&BigInt(a.validAfter)<=BigInt(Math.floor(now/1000))&&BigInt(a.validBefore)>BigInt(Math.floor(now/1000))&&/^0x[0-9a-f]{64}$/i.test(a.nonce),'Invalid authorization window');
 ensure(e?.domain&&String(e.domain.chainId)===String(p.token.chain_id)&&same(e.domain.verifyingContract,p.token.address)&&e.domain.name===p.token.name&&e.domain.version===p.token.version,'EIP-712 domain mismatch');
 ensure(e.primaryType==='TransferWithAuthorization','Unreviewed EIP-712 type');
 const fields=[['from','address'],['to','address'],['value','uint256'],['validAfter','uint256'],['validBefore','uint256'],['nonce','bytes32']];
 ensure(canonical(e.types?.[e.primaryType]?.map(x=>[x.name,x.type]))===canonical(fields),'Unreviewed EIP-712 fields');
 ensure(Object.keys(e.message||{}).sort().join(',')==='from,nonce,to,validAfter,validBefore,value'&&canonical(e.message)===canonical(a),'EIP-712 message mismatch');
 const c=v.payment_mandate_contents;
 ensure(c?.payment_mandate_id===p.paymentRequestId&&c.payment_details_id===v.payment_details_id&&c.payment_response?.request_id===p.paymentRequestId&&c.payment_response.method_name==='https://www.x402.org','Prepared mandate identity mismatch');
 ensure(c.payment_details_total?.amount?.currency==='USD'&&c.payment_details_total.amount.value===v.payment_details_total&&decimalRaw(v.payment_details_total,6)>=decimalRaw(p.usdPrice,6),'Prepared USD total mismatch');
 ensure(canonical(JSON.parse(Buffer.from(c.payment_response.details.payment_payload,'base64').toString('utf8')))===canonical(x),'Prepared payload copies differ');
}
function quote(p,now){fresh(p,now);ensure(p.prepared&&now<Date.parse(p.prepared.quote_expires_at),'Quote expired; prepare and approve a new quote');ensure(BigInt(p.prepared.payment_payload.payload.authorization.validBefore)>BigInt(Math.floor(now/1000)),'Onchain authorization expired');}
function validateFinalized(v,p,signature){
 ensure(v?.cart_hash===p.prepared.cart_hash&&typeof v.payment_hash==='string'&&/^[a-f0-9]{64}$/i.test(v.payment_hash)&&typeof v.payment_mandate_json==='string'&&v.payment_mandate_json.length<100000,'Invalid finalizer response');
 const parsed=JSON.parse(v.payment_mandate_json);ensure(Object.keys(parsed).length===1,'Unexpected finalized envelope');const m=parsed.payment_mandate;
 ensure(m&&typeof m.user_authorization==='string'&&m.user_authorization.length>0,'Missing returned user authorization');
 const actual=clone(m.payment_mandate_contents),expected=clone(p.prepared.payment_mandate_contents),signed=JSON.parse(Buffer.from(actual.payment_response.details.payment_payload,'base64').toString('utf8'));
 ensure(signed.payload?.signature===signature,'Returned signature mismatch');signed.payload.signature='';
 ensure(canonical(signed)===canonical(p.prepared.payment_payload),'Finalizer changed unsigned payment terms');
 actual.payment_response.details.payment_payload=expected.payment_response.details.payment_payload;ensure(canonical(actual)===canonical(expected),'Finalizer changed mandate terms');
}
const paymentStates=new Set(HSP_PAYMENT_STATUSES);
function validateQuery(q,p){
 ensure(q?.merchant_name===p.merchant&&q.expected_merchant_name===p.merchant&&q.attribution_verified===true&&q.payment_request_id===p.paymentRequestId&&q.flow_id===p.flowId,'Payment attribution/identity mismatch');
 ensure(typeof q.status==='string'&&q.status.length>0&&q.status.length<=128&&!/[\u0000-\u001f\u007f]/.test(q.status),'Invalid payment status');
 ensure(q.payment&&typeof q.payment==='object'&&!Array.isArray(q.payment)&&typeof q.payment.gas_fee_advanced==='boolean','Payment record unavailable');
 ensure(q.payment.status===undefined||q.payment.status===q.status,'Inner and outer payment status differ');
 ensure(q.payment.status_reason===undefined||typeof q.payment.status_reason==='string','Invalid payment status reason');
 if(q.status!=='payment-finalized')return false;const r=q.payment;
 ensure(p.prepared&&r?.status===q.status&&r.flow_id===p.flowId&&r.payment_request_id===p.paymentRequestId&&r.content_id===p.contentId&&r.request_id===p.prepared.payment_details_id,'Finalized identifiers missing or mismatched');
 ensure(r.chain==='eip155:'+p.token.chain_id&&r.network===p.token.network&&r.extra_protocol===p.token.payment_protocol&&r.token===p.token.symbol&&same(r.token_address,p.token.address)&&same(r.to_pay_address,p.payTo)&&same(r.payer_address,p.payer),'Finalized terms mismatch');
 ensure(decimalRaw(r.amount,p.token.decimals)===raw(p.prepared.token_total_raw)&&decimalRaw(r.pay_amount,p.token.decimals)===raw(p.prepared.token_total_raw),'Finalized amount mismatch');
 ensure(typeof p.orderFee?.gasFeeAdvanced==='boolean'&&r.gas_fee_advanced===p.orderFee.gasFeeAdvanced&&/^0x[0-9a-f]{64}$/i.test(r.tx_signature)&&Number.isFinite(Date.parse(r.completed_at)),'Finalized chain proof incomplete');return true;
}
function observedPayment(q,p){
 const text=x=>publicStatusText(x)??null;
 const tokenBound=q?.payment?.chain==='eip155:'+p.token.chain_id&&q.payment.network===p.token.network&&q.payment.token===p.token.symbol&&same(q.payment.token_address,p.token.address)&&q.payment.extra_protocol===p.token.payment_protocol;
 const observedRaw=value=>{if(!tokenBound)return null;try{return decimalRaw(value,p.token.decimals).toString();}catch{return null;}};
 return {status:text(q?.status),statusReason:text(q?.payment?.status_reason),merchantName:text(q?.merchant_name),
  observedTokenAmounts:{tokenBindingVerified:tokenBound,authorizationRaw:observedRaw(q?.payment?.amount),paidRaw:observedRaw(q?.payment?.pay_amount),unit:'raw token units'},
  expectedMerchantName:text(q?.expected_merchant_name),attributionVerified:typeof q?.attribution_verified==='boolean'?q.attribution_verified:null,
  responseFlowId:text(q?.flow_id),responsePaymentRequestId:text(q?.payment_request_id),network:text(q?.payment?.network),
  recipient:text(q?.payment?.to_pay_address),payer:text(q?.payment?.payer_address),transactionHash:text(q?.payment?.tx_signature),
  gasFeeAdvanced:typeof q?.payment?.gas_fee_advanced==='boolean'?q.payment.gas_fee_advanced:null,observedAt:new Date().toISOString()};
}
export function paymentReport(p){
 const observed=p.lastQuery??(p.receipt?observedPayment(p.receipt,p):{});
 return {mode:p.mode,source:p.lastQuery?'SAVED_QUERY_PAYMENT_OBSERVATION':p.receipt?'SAVED_FINALIZED_RECEIPT':'UNAVAILABLE',
  status:observed.status??null,statusReason:observed.statusReason??null,
  responseFlowId:observed.responseFlowId??null,responsePaymentRequestId:observed.responsePaymentRequestId??null,
  observedTokenAmounts:observed.observedTokenAmounts??{tokenBindingVerified:false,authorizationRaw:null,paidRaw:null,unit:'raw token units'},
  paymentRequestId:p.paymentRequestId,flowId:p.flowId??null,merchantName:observed.merchantName??null,
  attributionVerified:observed.attributionVerified??null,network:observed.network??null,
  tokenTotalRaw:p.prepared?.token_total_raw??null,tokenTotalRawSource:'PREPARE_PAYMENT',amountUnit:'raw authorization units',
  recipient:observed.recipient??null,payer:observed.payer??null,transactionHash:observed.transactionHash??null,
  gasFeeAdvanced:observed.gasFeeAdvanced??null,observedAt:observed.observedAt??null,
  queryError:p.lastQueryError??null,
  nextAction:p.state==='ORDER_VERIFIED'&&p.lastQuoteRejection&&p.submissionAttempted===false&&observed.status==='payment-required'?'PREPARE_NEW_QUOTE':null,
  unavailableFields:'null means unavailable; authorization is not funds received'};
}
function privateDatabase(path){
 if(path===':memory:')return;
 ensure(typeof path==='string'&&path.length>0,'Private database path required');
 const parent=lstatSync(dirname(resolve(path)));
 ensure(parent.isDirectory()&&(parent.mode&0o077)===0,'Database parent must be a private directory (0700)');
 if(!existsSync(path))closeSync(openSync(path,'wx',0o600));
 ensure(lstatSync(path).isFile()&&!lstatSync(path).isSymbolicLink(),'Database must be a regular file');
 chmodSync(path,0o600);
 for(const suffix of ['-wal','-shm'])if(existsSync(path+suffix)){
  ensure(lstatSync(path+suffix).isFile()&&!lstatSync(path+suffix).isSymbolicLink(),'Unsafe database sidecar');
  chmodSync(path+suffix,0o600);
 }
}
// Read-only outage reporting: do not connect HSP, create a database, or expose a new live ingress.
export function readSavedCheckout(path,id){
 ensure(typeof path==='string'&&path!==':memory:'&&existsSync(path),'Saved checkout database is required');
 const directory=lstatSync(dirname(resolve(path))),file=lstatSync(path);
 ensure(directory.isDirectory()&&!directory.isSymbolicLink()&&(directory.mode&0o077)===0,'Saved checkout requires a private directory');
 ensure(file.isFile()&&!file.isSymbolicLink()&&(file.mode&0o077)===0,'Saved checkout must be a private regular file');
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  const row=db.prepare('SELECT record FROM actionpay_checkout WHERE id=?').get(id);ensure(row,'Unknown purchase');
  return JSON.parse(row.record);
 }finally{db.close();}
}
// Opaque envelope member names below are documented in the official submit_payment
// description/input description in the 2026-12-03 tools/list capture, not guessed from a receipt.
export class TaskCheckout{
 #db;#adapter;#tasks;
 constructor(path,gateway,taskPath=path===':memory:'?':memory:':path+'.tasks.sqlite'){
  ensure(adapters.has(gateway),'Service-owned gateway required');this.#adapter=adapters.get(gateway);
  privateDatabase(path);privateDatabase(taskPath);
  this.#db=new DatabaseSync(path);
  this.#db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS actionpay_checkout(id TEXT PRIMARY KEY,task_digest TEXT UNIQUE NOT NULL,version INTEGER NOT NULL,record TEXT NOT NULL); CREATE TABLE IF NOT EXISTS actionpay_checkout_tx(tx TEXT PRIMARY KEY,purchase_id TEXT UNIQUE NOT NULL)');
  privateDatabase(path);
  try{
   this.#tasks=this.#adapter.mode==='LIVE_HSP_QA'?createHspTaskService(taskPath):createFixtureTaskService(taskPath,{resolve:async order=>({
    storedOrder:await this.#call('get_order',{flow_id:order.flowId}),
    response:await this.#call('query_payment',{flow_id:order.flowId,expected_merchant_name:order.merchant})
   })});
   privateDatabase(taskPath);
  }catch(e){this.#db.close();throw e;}
 }
 close(){try{this.#tasks.close();}finally{this.#db.close();}}

 get(id){const r=this.#db.prepare('SELECT record FROM actionpay_checkout WHERE id=?').get(id);ensure(r,'Unknown purchase');const p=JSON.parse(r.record);ensure(p.mode===this.#adapter.mode,'Gateway mode differs from saved purchase');return p;}
 #save(p){const version=p.version;p.version++;const r=this.#db.prepare('UPDATE actionpay_checkout SET record=?,version=? WHERE id=? AND version=?').run(JSON.stringify(p),p.version,p.id,version);ensure(r.changes===1,'Concurrent operation; reload state');return clone(p);}
 #call(name,args){return this.#adapter.call(name,clone(args));}
 create({payTo,payer,maxTokenRaw,task='VERIFY_PROJECT_ARTIFACT'},now=Date.now()){
  ensure(Number.isSafeInteger(now),'Invalid clock');ensure(task==='VERIFY_PROJECT_ARTIFACT','Unsupported task');
  ensure(address(payTo)&&address(payer),'Supply recipient and payer separately');raw(maxTokenRaw);
  const t=token(this.#adapter.config),id='actionpay-'+randomUUID(),paymentRequestId=id+'-payment';
  const expectedHash=expectedArtifactHash(),contentId=taskContentId({id,expectedHash});
  const taskDigest=hash({id,kind:task,artifact:'core.mjs',expectedHash});
  const expiresAt=now+15*60*1000,usdPrice='0.02';
  const cart={contents:{
   id:contentId,user_cart_confirmation_required:true,cart_expiry:new Date(expiresAt).toISOString(),
   payment_request:{
    method_data:[{supported_methods:'https://www.x402.org/',data:{x402Version:2,network:t.network,chain_id:t.chain_id,contract_address:t.address,pay_to:payTo,coin:t.symbol}}],
    details:{
     id:paymentRequestId,
     display_items:[{label:'Fixed artifact integrity '+taskDigest,amount:{currency:'USD',value:usdPrice}}],
     total:{label:'Fixed artifact integrity check',amount:{currency:'USD',value:usdPrice}}
    }
   }
  }};
  const p={id,version:0,mode:this.#adapter.mode,state:'AWAITING_RECIPIENT_CONFIRMATION',merchant:'Krako',payTo,payer,maxTokenRaw,usdPrice,token:t,taskDigest,expectedHash,contentId,cart,paymentRequestId,createdAt:now,expiresAt,approvals:{},payment:'NOT_EXECUTED'};
  this.#db.prepare('INSERT INTO actionpay_checkout(id,task_digest,version,record) VALUES(?,?,?,?)').run(id,taskDigest,0,JSON.stringify(p));return clone(p);
 }

 review(id,stage){ensure(['RECIPIENT','PAYER','SIGN','SUBMIT'].includes(stage),'Unknown approval stage');return review(this.get(id),stage);}
 confirm(id,stage,approvalDigest,now=Date.now()){
  const p=this.get(id),states={RECIPIENT:'AWAITING_RECIPIENT_CONFIRMATION',PAYER:'ORDER_VERIFIED',SIGN:'AWAITING_SIGNATURE',SUBMIT:'AWAITING_SUBMISSION_APPROVAL'};
  ensure(states[stage]===p.state,'Approval unavailable in this state');fresh(p,now);if(['SIGN','SUBMIT'].includes(stage))quote(p,now);
  ensure(review(p,stage).approvalDigest===approvalDigest,'Approval does not match current purchase');p.approvals[stage]=approvalDigest;return this.#save(p);
 }
 async createOrder(id,now=Date.now()){
  let p=this.get(id);fresh(p,now);ensure(p.state==='AWAITING_RECIPIENT_CONFIRMATION'&&p.approvals.RECIPIENT===review(p,'RECIPIENT').approvalDigest,'Recipient confirmation required');ensure(sameToken(token(await this.#call('get_chain_config',{})),p.token),'Current QA token configuration changed');p.state='ORDER_CREATION_UNKNOWN';p=this.#save(p);
  try{const v=await this.#call('create_order',{merchant_name:p.merchant,pay_to:p.payTo,cart_mandate:p.cart});ensure(v?.merchant_name===p.merchant&&v.payment_request_id===p.paymentRequestId&&identifier(v.flow_id)&&typeof v.payment_url==='string'&&new URL(v.payment_url).protocol==='https:','Created order mismatch');p.flowId=v.flow_id;p.paymentUrl=v.payment_url;p.state='ORDER_CREATED';return this.#save(p);}catch(e){throw Error('Order outcome unknown; recover, never create again. '+e.message);}
 }
 async readOrder(id,now=Date.now()){const p=this.get(id);fresh(p,now);ensure(p.state==='ORDER_CREATED'&&identifier(p.flowId),'Order readback unavailable');Object.assign(p,validateOrder(await this.#call('get_order',{flow_id:p.flowId}),p));p.state='ORDER_VERIFIED';return this.#save(p);}
 async prepare(id,now=Date.now()){
  let p=this.get(id);const started=performance.now();
  const currentTime=()=>p.mode==='LIVE_HSP_QA'?Date.now():now+Math.ceil(performance.now()-started);
  fresh(p,now);ensure(['ORDER_VERIFIED','AWAITING_SIGNATURE','AWAITING_SUBMISSION_APPROVAL'].includes(p.state)&&p.approvals.PAYER===review(p,'PAYER').approvalDigest,'Payer confirmation required');
  ensure(sameToken(token(await this.#call('get_chain_config',{})),p.token),'Current QA token configuration changed');
  const order=await this.#call('get_order',{flow_id:p.flowId});Object.assign(p,validateOrder(order,p));
  p.orderObservation={status:publicStatusText(order.status,128)??null,flowId:p.flowId,observedAt:new Date().toISOString()};
  if(order.status!=='payment-required'){
   delete p.approvals.SIGN;delete p.approvals.SUBMIT;
   p.state='PAYMENT_PENDING';p.payment='UNCONFIRMED';this.#save(p);
   throw Error('Order is no longer unpaid; query the same payment. Actual order status: '+(p.orderObservation.status??'unavailable'));
  }
  fresh(p,currentTime());delete p.approvals.SIGN;delete p.approvals.SUBMIT;delete p.finalized;
  p.state='PREPARATION_UNKNOWN';p=this.#save(p);
  const v=await this.#call('prepare_payment',{flow_id:p.flowId,payer:p.payer,protocol:p.token.payment_protocol});
  validatePrepared(v,p,currentTime());p.prepared=clone(v);p.preparedDigest=hash(v);p.state='AWAITING_SIGNATURE';return this.#save(p);
 }
 async signingRequest(id,now=Date.now()){
  const p=this.get(id),started=performance.now();quote(p,now);
  ensure(typeof p.orderFee?.gasFeeAdvanced==='boolean','Refresh the order and prepare a new quote to review gas treatment');
  ensure(p.state==='AWAITING_SIGNATURE'&&p.approvals.SIGN===review(p,'SIGN').approvalDigest,'Separate signature approval required');
  ensure(typeof this.#adapter.readBalance==='function','Signing requires a service-owned token balance reader');
  const balance=await this.#adapter.readBalance({chainId:p.token.chain_id,tokenAddress:p.token.address,payer:p.payer});
  const expectedSource=p.mode==='LIVE_HSP_QA'?'QA_RPC_READ_ONLY':'FIXTURE_ONLY';
  ensure(balance?.source===expectedSource&&balance.chainId===p.token.chain_id&&same(balance.tokenAddress,p.token.address)&&same(balance.payer,p.payer),'Token balance identity mismatch');
  ensure(typeof balance.balanceRaw==='string'&&/^(0|[1-9]\d{0,77})$/.test(balance.balanceRaw)&&BigInt(balance.balanceRaw)<2n**256n,'Invalid raw token balance');
  ensure(BigInt(balance.balanceRaw)>=raw(p.prepared.token_total_raw),'Insufficient configured token balance; fund the payer manually before signing');
  const current=this.get(id);
  ensure(current.version===p.version&&current.preparedDigest===p.preparedDigest&&current.state==='AWAITING_SIGNATURE'&&current.approvals.SIGN===review(current,'SIGN').approvalDigest,'Purchase changed during balance check; review again');
  // Fixture clocks keep deterministic dates, but elapsed RPC time still consumes the quote.
  const checkedAt=p.mode==='LIVE_HSP_QA'?Date.now():now+Math.ceil(performance.now()-started);
  quote(current,checkedAt);
  return {review:review(current,'SIGN'),eip712:clone(current.prepared.eip712),balance:clone(balance)};
 }
 async finalize(id,signature,now=Date.now()){
  let p=this.get(id);ensure(typeof signature==='string'&&/^0x[0-9a-f]{130}$/i.test(signature),'Wallet signature required');await this.signingRequest(id,now);p.state='FINALIZATION_UNKNOWN';p=this.#save(p);
  const v=await this.#call('finalize_payment',{signature,payment_payload:p.prepared.payment_payload,payment_mandate_contents:p.prepared.payment_mandate_contents,cart_hash:p.prepared.cart_hash});validateFinalized(v,p,signature);p.finalized=clone(v);p.state='AWAITING_SUBMISSION_APPROVAL';return this.#save(p);
 }
 async submit(id,now=Date.now()){
  let p=this.get(id);quote(p,now);ensure(p.state==='AWAITING_SUBMISSION_APPROVAL'&&p.approvals.SUBMIT===review(p,'SUBMIT').approvalDigest,'Separate submission approval required');
  p.state='SUBMISSION_UNKNOWN';p.submissionAttempted=true;p.submissionAttempts=(p.submissionAttempts??0)+1;p.payment='UNCONFIRMED';delete p.submissionError;p=this.#save(p);
  const reservedVersion=p.version;
  try{
   const response=await this.#call('submit_payment',{payment_mandate_json:p.finalized.payment_mandate_json});
   const rejection=gatewaySubmissionError(response);
   if(rejection){
    p.submissionError=rejection;
    if(rejection.code===30043){
     p.quoteRejection={...rejection,preparedDigest:p.preparedDigest,paymentDetailsId:p.prepared.payment_details_id};
     p.rejectedPaymentDetailsIds=[...new Set([...(p.rejectedPaymentDetailsIds??[]),...(p.lastQuoteRejection?[p.lastQuoteRejection.paymentDetailsId]:[]),p.prepared.payment_details_id])];p.state='QUOTE_REJECTED';
    }
    return this.#save(p);
   }
   p.state='AWAITING_PAYMENT_QUERY';return this.#save(p);
  }catch(error){
   const current=this.get(id);
   if(current.version===reservedVersion){
    current.submissionError={source:publicStatusText(error?.source)||'UNCLASSIFIED',message:publicStatusText(error?.message)||'Submission unavailable',...(Number.isSafeInteger(error?.code)?{code:error.code}:{})};
    this.#save(current);
   }
   const failure=Error('Submission outcome unknown; query only, never resubmit. '+(publicStatusText(error?.message)||'Submission unavailable'));
   if(Number.isSafeInteger(error?.code))failure.code=error.code;
   throw failure;
  }
 }
 async recover(id){
  let p=this.get(id);if(['FINALIZED','FULFILLED'].includes(p.state))return p;
  ensure(['ORDER_CREATION_UNKNOWN','PREPARATION_UNKNOWN','FINALIZATION_UNKNOWN','SUBMISSION_UNKNOWN','AWAITING_PAYMENT_QUERY','PAYMENT_PENDING','PAYMENT_TIMEOUT','PAYMENT_SAFE','PAYMENT_FAILED','PAYMENT_UNKNOWN','QUOTE_REJECTED'].includes(p.state),'No pending operation to recover');
  const before=clone(p);
  try{
   const q=await this.#call('query_payment',{payment_request_id:p.paymentRequestId,expected_merchant_name:p.merchant});
   p.lastQuery=observedPayment(q,p);delete p.lastQueryError;
   if(!p.flowId){
    ensure(q?.merchant_name===p.merchant&&q.expected_merchant_name===p.merchant&&q.attribution_verified===true&&q.payment_request_id===p.paymentRequestId&&identifier(q.flow_id),'Unknown order recovery mismatch');
    p.flowId=q.flow_id;Object.assign(p,validateOrder(await this.#call('get_order',{flow_id:p.flowId}),p));
    if(q.status==='payment-required'){p.lastPaymentStatus=q.status;p.state='ORDER_VERIFIED';return this.#save(p);}
   }
   if(['PREPARATION_UNKNOWN','FINALIZATION_UNKNOWN'].includes(p.state)&&p.submissionAttempted!==true&&q.status==='payment-required'){
    validateQuery(q,p);Object.assign(p,validateOrder(await this.#call('get_order',{flow_id:p.flowId}),p));
    delete p.prepared;delete p.preparedDigest;delete p.finalized;delete p.approvals.SIGN;delete p.approvals.SUBMIT;
    p.lastPaymentStatus=q.status;p.state='ORDER_VERIFIED';p.payment='NOT_EXECUTED';return this.#save(p);
   }
   const finalized=validateQuery(q,p);p.lastPaymentStatus=q.status;
   if(p.state==='QUOTE_REJECTED'&&p.quoteRejection?.source==='SUBMIT_PAYMENT_GATEWAY_DATA'&&p.quoteRejection.code===30043&&!p.quoteRejection.recoveryBlocked){
    const noTransaction=q.payment.tx_signature===undefined||q.payment.tx_signature==='';
    const sameInnerStatus=q.payment.status===undefined||q.payment.status==='payment-required';
    if(q.status==='payment-required'&&noTransaction&&sameInnerStatus){
     ensure(q.payment.request_id===undefined||q.payment.request_id===p.quoteRejection.paymentDetailsId,'Rejected quote query belongs to a different payment attempt');
     const order=await this.#call('get_order',{flow_id:p.flowId}),snapshot=validateOrder(order,p);
     if(order.status!=='payment-required')before.quoteRejection.recoveryBlocked=true;
     ensure(order.status==='payment-required'&&snapshot.storedCartDigest===p.storedCartDigest,'Rejected quote needs the unchanged unpaid order');
     Object.assign(p,snapshot);p.lastQuoteRejection=clone(p.quoteRejection);
     delete p.quoteRejection;delete p.prepared;delete p.preparedDigest;delete p.finalized;delete p.approvals.SIGN;delete p.approvals.SUBMIT;delete p.submissionError;
     p.submissionAttempted=false;p.state='ORDER_VERIFIED';p.payment='NOT_EXECUTED';return this.#save(p);
    }
    // Any payment progress or transaction evidence keeps the existing payment query-only.
    p.quoteRejection.recoveryBlocked=true;
   }
   if(finalized){
    this.#db.exec('BEGIN IMMEDIATE');
    try{this.#db.prepare('INSERT INTO actionpay_checkout_tx(tx,purchase_id) VALUES(?,?)').run(q.payment.tx_signature.toLowerCase(),p.id);
     p.state='FINALIZED';p.payment=p.mode==='LIVE_HSP_QA'?'VERIFIED_HSP_FINALIZED':'FIXTURE_FINALIZED';p.receipt=clone(q);
     const saved=this.#save(p);this.#db.exec('COMMIT');return saved;
    }catch(e){this.#db.exec('ROLLBACK');throw e;}
   }
   p.state=!paymentStates.has(q.status)?'PAYMENT_UNKNOWN':q.status==='payment-safe'?'PAYMENT_SAFE':q.status==='payment-timeout'?'PAYMENT_TIMEOUT':q.status==='payment-failed'?'PAYMENT_FAILED':'PAYMENT_PENDING';
   p.payment='UNCONFIRMED';return this.#save(p);
  }catch(error){
   // Keep the actual observation/error for reporting, without accepting any failed validation.
   if(this.get(id).version===before.version){
    before.lastQuery=p.lastQuery??before.lastQuery;
    before.lastQueryError={message:publicStatusText(error?.message)||'Payment query unavailable',...(Number.isSafeInteger(error?.code)?{code:error.code}:{})};
    this.#save(before);
   }
   throw error;
  }
 }
 async watch(id,{onObservation,onPending,maxDurationMs}={}){
  const p=this.get(id);
  ensure(['SUBMISSION_UNKNOWN','AWAITING_PAYMENT_QUERY','PAYMENT_PENDING','PAYMENT_TIMEOUT','PAYMENT_SAFE','PAYMENT_FAILED','PAYMENT_UNKNOWN','QUOTE_REJECTED','FINALIZED','FULFILLED'].includes(p.state),'Submit or recover the original payment before watching');
  return {mode:p.mode,...await pollPayment({paymentRequestId:p.paymentRequestId,flowId:p.flowId,onObservation,onPending,maxDurationMs,
   query:async()=>paymentReport(await this.recover(id))})};
 }
 async fulfill(id){
  let p=this.get(id);ensure(['FINALIZED','FULFILLED'].includes(p.state),'Verified final payment required');
  if(p.state==='FULFILLED'){const result=this.#tasks.result(id);ensure(result&&result.digest===p.resultDigest,'Saved fulfillment missing');return {state:p.state,mode:p.mode,result};}
  const binding={id:p.id,expectedHash:p.expectedHash,flowId:p.flowId,paymentRequestId:p.paymentRequestId,
   paymentDetailsId:p.prepared.payment_details_id,merchant:p.merchant,chainId:p.token.chain_id,network:p.token.network,
   symbol:p.token.symbol,decimals:p.token.decimals,protocol:p.token.payment_protocol,payer:p.payer,payee:p.payTo,
   tokenAddress:p.token.address,tokenTotalRaw:p.prepared.token_total_raw,cartDigest:p.storedCartDigest,contentId:p.contentId};
  this.#tasks.register(binding);
  let result=this.#tasks.result(id);
  if(!result){const settled=await this.#tasks.reconcile(id);ensure(['PAID','DONE'].includes(settled.status),'Task settlement check held: '+settled.reason);result=this.#tasks.execute(id)||this.#tasks.result(id);}
  ensure(result,'Task result unavailable');p.state='FULFILLED';p.resultDigest=result.digest;p=this.#save(p);
  return {state:p.state,mode:p.mode,result};
 }

}
