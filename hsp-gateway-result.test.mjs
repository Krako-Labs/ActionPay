import test from 'node:test';
import assert from 'node:assert/strict';
import {gatewaySubmissionError} from './hsp-gateway-result.mjs';

test('documented forwarded Gateway error preserves numeric code and public message', () => {
 assert.deepEqual(gatewaySubmissionError({data:{code:30043,msg:'Quote expired',data:null}}),
  {source:'SUBMIT_PAYMENT_GATEWAY_DATA',code:30043,message:'Quote expired'});
 assert.equal(gatewaySubmissionError({data:{code:0,msg:'success',data:{}}}),null);
 assert.equal(gatewaySubmissionError({data:{code:10002,msg:'Unauthorized',data:null}}).code,10002);
});

test('strings, RPC errors, unknown nesting and ambiguous envelopes are not Gateway rejections', () => {
 for(const value of [
  {code:30043,msg:'Quote expired',data:null},
  {error:{code:30043,message:'expired'}},
  {data:{code:'30043',msg:'expired',data:null}},
  {data:{code:30043,message:'expired',data:null}},
  {data:{code:30043,msg:'expired'}},
  {data:{code:30043,msg:'expired',data:null,extra:true}},
  {data:{result:{code:30043,msg:'expired',data:null}}},
  {data:{code:30043,msg:'expired',data:null},error:true},
  {data:'code 30043: expired'},
 ]) assert.equal(gatewaySubmissionError(value),null);
});

test('Gateway message reporting does not expose signatures or bearer authorization', () => {
 const jwt='a'.repeat(25)+'.'+'b'.repeat(25)+'.'+'c'.repeat(25);
 const error=gatewaySubmissionError({data:{code:30043,msg:jwt+' 0x'+'5'.repeat(130),data:null}});
 assert.doesNotMatch(error.message,/a{25}|5{130}/);
 assert.match(error.message,/redacted/);
});
