import test from 'node:test';import assert from 'node:assert/strict';import {probe,read,codeSize,abiWords} from './sponsor-chain-check.mjs';
const b={number:'0x1',timestamp:'0x'+Math.floor(Date.now()/1000).toString(16),hash:'0x'+'a'.repeat(64)};
const word=v=>BigInt(v).toString(16).padStart(64,'0');
test('write methods and malformed evidence blocked',()=>{assert.throws(()=>read('eth_sendRawTransaction'));assert.throws(()=>codeSize('0x1'));assert.throws(()=>abiWords('0x',1));assert.throws(()=>probe(()=> '0xb1'),/wrong chain/)});
import {tokens} from './sponsor-chain-check.mjs';
function fixture(m,p){if(m==='eth_chainId')return '0x85';if(m==='eth_getBlockByNumber')return b;if(m==='eth_getCode')return p[0]===tokens.permit2?'0x':'0x6001';if(m==='eth_call')return '0x'+word(6);throw Error('unexpected RPC')}
test('missing spender blocks permit2; token metadata does not approve payment',()=>{const r=probe(fixture);assert.equal(r.result.USDT.status,'BLOCKED_SPENDER_CODE_MISSING');assert.equal(r.result.USDC.status,'TOKEN_METADATA_ONLY');assert.equal(r.payment,'NOT_EXECUTED');assert.equal(r.hspAccess,'NOT_RECHECKED')});
test('wrong decimals and missing token code cannot pass',()=>{assert.equal(probe((m,p)=>m==='eth_call'?'0x'+word(18):fixture(m,p)).result.USDC.status,'BLOCKED_DECIMALS');assert.equal(probe((m,p)=>m==='eth_getCode'?'0x':fixture(m,p)).result.USDC.status,'BLOCKED_TOKEN_CODE_MISSING')});
