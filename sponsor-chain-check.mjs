import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
const URL='https://testnet.hsk.xyz';
const allowed=new Set(['eth_chainId','eth_getBlockByNumber','eth_getCode','eth_call']);
export function read(method,params=[]){
 if(!allowed.has(method))throw Error('read-only method required');
 const r=JSON.parse(execFileSync('/usr/bin/curl',['-fsS','--max-time','10','-H','Content-Type: application/json','--data',JSON.stringify({jsonrpc:'2.0',id:1,method,params}),URL],{encoding:'utf8',maxBuffer:1000000}));
 if(r.id!==1||r.error||r.result==null)throw Error('RPC failure '+(r.error?.code??''));return r.result;
}
const quantity=/^0x(?:0|[1-9a-f][0-9a-f]*)$/;
const hexbytes=/^0x(?:[0-9a-f]{2})*$/i;
export function codeSize(value){if(typeof value!=='string'||!hexbytes.test(value))throw Error('malformed bytecode');return (value.length-2)/2}
export function abiWords(value,n){if(typeof value!=='string'||!hexbytes.test(value)||value.length!==2+64*n)throw Error('invalid ABI response');return Array.from({length:n},(_,i)=>BigInt('0x'+value.slice(2+i*64,66+i*64)))}
function block(rpc){if(rpc('eth_chainId')!=='0x85')throw Error('wrong chain');const b=rpc('eth_getBlockByNumber',['latest',false]);if(!b||!quantity.test(b.number)||!quantity.test(b.timestamp)||!/^0x[0-9a-f]{64}$/i.test(b.hash))throw Error('invalid block');const t=Number(BigInt(b.timestamp)), now=Math.floor(Date.now()/1000);if(!Number.isSafeInteger(t)||t>now+15||now-t>120)throw Error('stale or future block');return b}
function pinned(rpc,b){if(rpc('eth_getBlockByNumber',[b.number,false])?.hash!==b.hash)throw Error('block changed')}
// Historical 2026-12-02 16:00 HSP QA get_chain_config evidence; not a current HSP authorization.
export const tokens={USDC:'0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6',USDT:'0x372325443233fEbaC1F6998aC750276468c83CC6',permit2:'0x85Afd346143690AFbEc392524A8bae1e9ea8f500'};
export function probe(rpc=read){
 const b=block(rpc),tag=b.number,bytes={};for(const [k,a] of Object.entries(tokens))bytes[k]=codeSize(rpc('eth_getCode',[a,tag]));
 const result={};for(const [symbol,protocol] of [['USDC','eip3009'],['USDT','permit2']]){
  if(!bytes[symbol]){result[symbol]={protocol,status:'BLOCKED_TOKEN_CODE_MISSING'};continue}
  const [dec]=abiWords(rpc('eth_call',[{to:tokens[symbol],data:'0x313ce567'},tag]),1);
  result[symbol]={protocol,decimals:Number(dec),status:dec!==6n?'BLOCKED_DECIMALS':protocol==='permit2'&&!bytes.permit2?'BLOCKED_SPENDER_CODE_MISSING':'TOKEN_METADATA_ONLY'};
 }
 pinned(rpc,b);return {project:'ActionPay',mode:'PUBLIC_CHAIN_READ_HISTORICAL_HSP_CONFIG',chainId:133,block:tag,blockHash:b.hash,bytes,result,hspAccess:'NOT_RECHECKED',authorization:'REQUIRED',payment:'NOT_EXECUTED'};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)console.log(JSON.stringify(probe(),null,2));
