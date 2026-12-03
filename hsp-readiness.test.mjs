import test from 'node:test';import assert from 'node:assert/strict';import {validate,check} from './hsp-readiness.mjs';
const req={create_order:['merchant_name','pay_to','cart_mandate'],get_order:['flow_id'],prepare_payment:['flow_id','payer','protocol'],finalize_payment:['signature','payment_payload','payment_mandate_contents','cart_hash'],estimate_fee:['payment_request_id','payment_payload','merchant_name'],submit_payment:['payment_mandate_json'],query_payment:['expected_merchant_name'],get_chain_config:[]};
const tools=Object.entries(req).map(([name,required])=>({name,inputSchema:{required}}));
const addr='0x'+'1'.repeat(40);const config={networks:[{chain_id:133,is_testnet:true,name:'hashkey-testnet'}],tokens:['USDC','USDT'].map(symbol=>({chain_id:133,symbol,decimals:6,is_stablecoin:true,address:addr,permit2_spender:addr,payment_protocol:symbol==='USDC'?'eip3009':'permit2'}))};
test('verified config never means paid',()=>{assert.equal(validate(tools,config).paymentStatus,'NOT_EXECUTED');assert.throws(()=>validate(tools.filter(x=>x.name!=='finalize_payment'),config));assert.throws(()=>validate(tools,{...config,networks:[]}));assert.throws(()=>validate(tools,{...config,tokens:[{...config.tokens[0],decimals:18},config.tokens[1]]}));});
test('read-only transport sends exactly four protocol operations, no wallet/order/payment',async()=>{const seen=[];const fetcher=async(url,opts)=>{const q=JSON.parse(opts.body);seen.push(q);const data=q.method==='initialize'?{protocolVersion:'2025-03-26'}:q.method==='tools/list'?{tools}:{structuredContent:config};return q.id===undefined?new Response(null,{status:202}):new Response(JSON.stringify({jsonrpc:'2.0',id:q.id,result:data}),{status:200});};const r=await check(fetcher);assert.equal(r.paymentStatus,'NOT_EXECUTED');assert.deepEqual(seen.map(x=>x.method),['initialize','notifications/initialized','tools/list','tools/call']);assert.equal(seen[3].params.name,'get_chain_config');});
test('HTTP rejection never becomes readiness',async()=>{await assert.rejects(check(async()=>new Response('',{status:403})),/403/);});

test('reject duplicate tool names and malformed required field arrays',()=>{assert.throws(()=>validate([...tools,tools[0]],config));assert.throws(()=>validate(tools.map(t=>t.name==='submit_payment'?{...t,inputSchema:{required:'payment_mandate_json'}}:t),config))});

test('default transport is disabled without local QA confirmation',async()=>{const old=process.env.HSP_QA_READ_ONLY_CONFIRMED;delete process.env.HSP_QA_READ_ONLY_CONFIRMED;try{await assert.rejects(check(),/not enabled/)}finally{if(old!==undefined)process.env.HSP_QA_READ_ONLY_CONFIRMED=old}});

test('readiness finds matching responses in SSE batches after notifications',async()=>{
 const seen=[];
 const fetcher=async(url,opts)=>{
  const q=JSON.parse(opts.body);seen.push(q);
  if(q.id===undefined)return new Response(null,{status:202});
  const result=q.method==='initialize'?{protocolVersion:'2025-03-26'}:q.method==='tools/list'?{tools}:{structuredContent:config};
  const notice={jsonrpc:'2.0',method:'notifications/message',params:{data:'fixture notification'}};
  const text=': fixture keepalive\r\n\r\ndata: '+JSON.stringify(notice)+'\r\n\r\nevent: message\r\ndata: '+JSON.stringify([notice,{jsonrpc:'2.0',id:q.id,result}])+'\r\n\r\n';
  return new Response(text,{status:200,headers:{'Content-Type':'text/event-stream'}});
 };
 assert.equal((await check(fetcher)).paymentStatus,'NOT_EXECUTED');
 assert.deepEqual(seen.filter(q=>q.method==='tools/call').map(q=>q.params.name),['get_chain_config']);
});
