import test from 'node:test';
import assert from 'node:assert/strict';
import {fixtureQaTokenBalanceReader} from './qa-token-balance.mjs';
const request={chainId:133,tokenAddress:'0x'+'1'.repeat(40),payer:'0x'+'2'.repeat(40)};
const block={number:'0x123',hash:'0x'+'a'.repeat(64),timestamp:'0x'+Math.floor(Date.now()/1000).toString(16)};
function fixture(mutate=(method,value)=>value){
 const calls=[];
 const read=fixtureQaTokenBalanceReader(async(method,params)=>{
  calls.push({method,params});
  const value=method==='eth_chainId'?'0x85':method==='eth_getBlockByNumber'?{...block}:method==='eth_getCode'?'0x6000':method==='eth_call'?'0x'+(9007199254740993000001n).toString(16).padStart(64,'0'):undefined;
  return mutate(method,value,params,calls);
 });
 return {read,calls};
}
test('balance read pins chain, token, payer and block with exact uint256 units',async()=>{
 const f=fixture(),result=await f.read(request);
 assert.equal(result.source,'FIXTURE_ONLY');assert.equal(result.balanceRaw,'9007199254740993000001');
 assert.equal(result.blockHash,block.hash);
 assert.deepEqual(f.calls.find(x=>x.method==='eth_getCode').params,[request.tokenAddress,block.number]);
 assert.deepEqual(f.calls.find(x=>x.method==='eth_call').params,[{to:request.tokenAddress,data:'0x70a08231'+request.payer.slice(2).padStart(64,'0')},block.number]);
 assert.deepEqual(f.calls.filter(x=>x.method==='eth_getBlockByNumber').map(x=>x.params),[['latest',false],[block.number,false]]);
});
test('wrong chain, missing token bytecode, malformed balance and reorg stop the read',async()=>{
 for(const [method,broken] of [['eth_chainId','0xb1'],['eth_getCode','0x'],['eth_getCode','0x123'],['eth_call','0x123'],['eth_call',20001]]){
  const f=fixture((name,value)=>name===method?broken:value);
  await assert.rejects(f.read(request));
  if(method==='eth_chainId')assert.equal(f.calls.length,1);
 }
 const reorg=fixture((method,value,params)=>method==='eth_getBlockByNumber'&&params[0]!=='latest'?{...value,hash:'0x'+'b'.repeat(64)}:value);
 await assert.rejects(reorg.read(request),/block changed/);
});
test('balance RPC errors are not a zero or successful balance',async()=>{
 const read=fixtureQaTokenBalanceReader(async()=>{throw Error('fixture outage');});
 await assert.rejects(read(request),/fixture outage/);
 await assert.rejects(read({...request,chainId:177}),/Exact QA/);
});

test('stale, future, missing and malformed chain timestamps are rejected',async()=>{
 for(const timestamp of [undefined,'0xZZ','0x'+(Math.floor(Date.now()/1000)-121).toString(16),'0x'+(Math.floor(Date.now()/1000)+120).toString(16)]){
  const f=fixture((method,value)=>method==='eth_getBlockByNumber'?{...value,timestamp}:value);
  await assert.rejects(f.read(request),/timestamp|stale|future/);
  assert.equal(f.calls.some(x=>x.method==='eth_call'),false);
 }
});
