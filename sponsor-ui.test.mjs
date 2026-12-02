import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {makeServer} from './interactive.mjs';
test('sponsor UI exposes read-only evidence and rejects wrong chain, execution claims and request bodies',async()=>{
 const good={"project": "ActionPay", "chainId": 133, "mode": "PUBLIC_CHAIN_READ_HISTORICAL_HSP_CONFIG", "block": "0x1", "blockHash": "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "payment": "NOT_EXECUTED", "hspAccess": "NOT_RECHECKED", "authorization": "REQUIRED", "result": {"USDC": {"protocol": "eip3009", "status": "TOKEN_METADATA_ONLY"}, "USDT": {"protocol": "permit2", "status": "BLOCKED_SPENDER_CODE_MISSING"}}};let j=good,calls=0;
 const s=makeServer(undefined,undefined,undefined, async()=>{calls++;return j});
 s.listen(0,'127.0.0.1');await once(s,'listening');const base='http://127.0.0.1:'+s.address().port,u=base+'/sponsor-chain';
 try{assert.match(await(await fetch(base)).text(),/id="sponsor-run"/);const post=()=>fetch(u,{method:'POST'});assert.deepEqual(await(await post()).json(),good);
 j={...good,chainId:177};assert.equal((await post()).status,503);
 j={...good,payment:'EXECUTED'};assert.equal((await post()).status,503);
 j={...good,blockHash:'bad'};assert.equal((await post()).status,503);
 assert.equal((await fetch(u,{method:'POST',body:'x'})).status,400);
 assert.equal((await fetch(u,{method:'POST',headers:{origin:'https://invalid.example'}})).status,403);
 assert.equal((await fetch(u)).status,404);assert.equal(calls,4);
 }finally{await new Promise(r=>s.close(r))}
});
