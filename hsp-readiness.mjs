import {pathToFileURL} from 'node:url';
const url='https://mcp-qa.hashkeymerchant.com/';
const contract={create_order:['merchant_name','pay_to','cart_mandate'],get_order:['flow_id'],prepare_payment:['flow_id','payer','protocol'],finalize_payment:['signature','payment_payload','payment_mandate_contents','cart_hash'],estimate_fee:['payment_request_id','payment_payload','merchant_name'],submit_payment:['payment_mandate_json'],query_payment:['expected_merchant_name'],get_chain_config:[]};
export function validate(tools,config){
 if(!Array.isArray(tools)||!config||!Array.isArray(config.networks)||!Array.isArray(config.tokens))throw Error('Invalid schema/config');
 for(const [name,fields] of Object.entries(contract)){const matches=tools.filter(x=>x?.name===name);const t=matches[0];if(matches.length!==1||!t||(fields.length>0&&(!Array.isArray(t.inputSchema?.required)||!fields.every(f=>t.inputSchema.required.includes(f)))))throw Error('Missing required schema: '+name);}
 const networks=config.networks.filter(n=>n.chain_id===133&&n.is_testnet===true&&n.name==='hashkey-testnet');if(networks.length!==1)throw Error('Wrong QA chain');
 const tokens=config.tokens.filter(t=>t.chain_id===133&&['USDC','USDT'].includes(t.symbol));
 for(const [symbol,protocol] of [['USDC','eip3009'],['USDT','permit2']]){const a=tokens.filter(t=>t.symbol===symbol);if(a.length!==1||a[0].decimals!==6||a[0].payment_protocol!==protocol||a[0].is_stablecoin!==true||!/^0x[0-9a-f]{40}$/i.test(a[0].address)||!/^0x[0-9a-f]{40}$/i.test(a[0].permit2_spender))throw Error('Unexpected token configuration');}
 return {network:networks[0].name,chainId:133,tools:Object.keys(contract).sort(),tokens:tokens.map(t=>({symbol:t.symbol,decimals:t.decimals,protocol:t.payment_protocol,address:t.address,permit2Spender:t.permit2_spender})),paymentStatus:'NOT_EXECUTED',authorization:'USER_CONFIRMATION_REQUIRED',next:'Confirm recipient separately, then payer and exact amount. No wallet or order was used.'};
}
export async function check(fetcher=fetch){
 // Local operator must verify official QA approval and registered egress before enabling network access.
 if(fetcher===fetch&&process.env.HSP_QA_READ_ONLY_CONFIRMED!=='1')throw Error('HSP QA read-only access not enabled');
 let session,version='2025-03-26';const trace=[];
 async function rpc(method,params,id){
  const headers={'Content-Type':'application/json','Accept':'application/json, text/event-stream'};if(session)headers['Mcp-Session-Id']=session;if(method!=='initialize')headers['MCP-Protocol-Version']=version;
  const r=await fetcher(url,{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',method,params,...(id===undefined?{}:{id})}),redirect:'error',signal:AbortSignal.timeout(12000)});
  session=r.headers.get('mcp-session-id')||session;trace.push({method,http:r.status});if(!r.ok)throw Error('HSP HTTP '+r.status);
  const body=await r.text();if(id===undefined)return null;const msg=body.trim().startsWith('{')?JSON.parse(body):JSON.parse(body.split('\n').find(l=>l.startsWith('data: ')).slice(6));
  if(msg.id!==id||msg.error||!msg.result||msg.result.isError)throw Error('HSP RPC failed');return msg.result;
 }
 const init=await rpc('initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'hsk-readonly-qa',version:'1.0'}},1);version=init.protocolVersion;if(version!=='2025-03-26')throw Error('Protocol not reviewed');
 await rpc('notifications/initialized',{});const list=await rpc('tools/list',{},2);
 if(!Array.isArray(list.tools)||!Object.keys(contract).every(n=>list.tools.some(t=>t.name===n)))throw Error('Incomplete tools');
 const response=await rpc('tools/call',{name:'get_chain_config',arguments:{}},3);
 const config=response.structuredContent??JSON.parse(response.content.find(x=>x.type==='text').text);
 return {mode:'LIVE_HSP_QA_READ_ONLY',at:new Date().toISOString(),trace,...validate(list.tools,config)};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)console.log(JSON.stringify(await check(),null,2));
