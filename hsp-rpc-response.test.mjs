import test from 'node:test';
import assert from 'node:assert/strict';
import {hspRpcResult} from './hsp-rpc-response.mjs';

const reply = (id = 3) => ({jsonrpc: '2.0', id, result: {ok: true}});
const notice = {jsonrpc: '2.0', method: 'notifications/message', params: {level: 'info', data: 'pending'}};
const sse = value => 'data: ' + JSON.stringify(value) + '\n\n';

test('single JSON response and JSON batch use the exact response ID', () => {
 assert.deepEqual(hspRpcResult(JSON.stringify(reply()), 3), {ok: true});
 assert.deepEqual(hspRpcResult(JSON.stringify([notice, reply(2), reply()]), 3), {ok: true});
 assert.throws(() => hspRpcResult(JSON.stringify(reply('3')), 3), /Missing/);
});

test('SSE batches and separate notifications before the matching result are accepted', () => {
 assert.deepEqual(hspRpcResult(sse([notice, reply()]), 3), {ok: true});
 assert.deepEqual(hspRpcResult(': keepalive\n\n' + sse(notice) + sse(reply(2)) + sse(reply()), 3), {ok: true});
});

test('multiline SSE data, event metadata and CRLF retain the JSON payload', () => {
 const text = 'event: message\r\nid: event-7\r\ndata: [{"jsonrpc":"2.0","method":"notifications/message","params":{}},\r\ndata: {"jsonrpc":"2.0","id":3,"result":{"ok":true}}]\r\n\r\n';
 assert.deepEqual(hspRpcResult(text, 3), {ok: true});
});

test('duplicate response IDs are rejected across batches and SSE events', () => {
 for (const text of [JSON.stringify([reply(), reply()]), sse([reply()]) + sse(reply())]) {
  assert.throws(() => hspRpcResult(text, 3), /ambiguous/);
 }
});

test('errors cannot masquerade as a successful result', () => {
 for (const message of [
  {...reply(), error: {code: -32603, message: 'failed'}},
  {...reply(), error: null},
  {...reply(), method: 'tools/call'},
  {jsonrpc: '2.0', id: 3},
  {...reply(), result: {isError: true, content: []}},
 ]) assert.throws(() => hspRpcResult(JSON.stringify(message), 3), /failed|Invalid/);
});

test('malformed messages, wrong version and missing IDs fail closed', () => {
 for (const text of ['', 'data: broken\n\n', '[]', '[null]', '[[{"jsonrpc":"2.0"}]]',
  JSON.stringify({...reply(), jsonrpc: '1.0'}), sse(notice), sse(reply(8))]) {
  assert.throws(() => hspRpcResult(text, 3));
 }
 assert.throws(() => hspRpcResult(JSON.stringify(reply()), undefined), /ID required/);
});

test('oversized responses are rejected before parsing', () => {
 assert.throws(() => hspRpcResult(' '.repeat(2000001), 3), /too large/);
});

test('server requests use independent IDs and cannot impersonate response envelopes', () => {
 const request = {jsonrpc: '2.0', id: 3, method: 'ping'};
 for (const text of [JSON.stringify([request, reply()]), sse([request, reply()])]) {
  assert.deepEqual(hspRpcResult(text, 3), {ok: true});
 }
 for (const malformed of [{...request, result: {}}, {...request, error: {code: -1}}]) {
  assert.throws(() => hspRpcResult(sse([malformed, reply()]), 3), /Invalid/);
 }
});

test('correlated standard JSON-RPC errors preserve code and bounded public message', () => {
 const message={jsonrpc:'2.0',id:3,error:{code:30043,message:'Quote expired'}};
 assert.throws(()=>hspRpcResult(sse([notice,message]),3),error=>error.code===30043&&error.source==='JSON_RPC_ERROR'&&error.message.includes('Quote expired'));
 const jwt='a'.repeat(25)+'.'+'b'.repeat(25)+'.'+'c'.repeat(25);
 message.error.message='failure '+jwt+' 0x'+'5'.repeat(130)+'x'.repeat(3000);
 assert.throws(()=>hspRpcResult(JSON.stringify(message),3),error=>error.code===30043&&error.message.length<2100&&!error.message.includes(jwt)&&!error.message.includes('5'.repeat(130)));
});

test('unknown tool-error envelopes and text cannot manufacture a Gateway error code', () => {
 for(const value of [
  {jsonrpc:'2.0',id:3,result:{isError:true,content:[{type:'text',text:'Gateway code 30043: quote expired'}]}},
  {jsonrpc:'2.0',id:3,error:{code:'30043',message:'Quote expired'}},
  {jsonrpc:'2.0',id:3,error:{message:'code 30043'}},
  {jsonrpc:'2.0',id:3,error:{code:30043,message:'expired'},result:{}},
 ]) assert.throws(()=>hspRpcResult(JSON.stringify(value),3),error=>error.code===undefined);
});
