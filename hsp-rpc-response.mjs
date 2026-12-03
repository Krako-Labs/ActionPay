import {publicStatusText} from './hsp-payment-poll.mjs';
// MCP 2025-03-26 permits JSON-RPC batches in JSON and SSE responses.
// Match the requested response across notifications; never infer a payment from other messages.
export function hspRpcResult(text, id) {
 if (typeof text !== 'string' || text.length > 2000000) throw Error('HSP response too large or invalid');
 if (!(typeof id === 'string' || Number.isSafeInteger(id))) throw Error('HSP request ID required');
 const messages = [];
 function append(value) {
  const batch = Array.isArray(value) ? value : [value];
  if (batch.length === 0) throw Error('Empty HSP batch');
  for (const message of batch) {
   if (!message || typeof message !== 'object' || Array.isArray(message) || message.jsonrpc !== '2.0') {
    throw Error('Invalid HSP message');
   }
   if (Object.hasOwn(message, 'method') &&
       (typeof message.method !== 'string' || !message.method ||
        Object.hasOwn(message, 'result') || Object.hasOwn(message, 'error'))) {
    throw Error('Invalid HSP request envelope');
   }
   messages.push(message);
   if (messages.length > 10000) throw Error('Too many HSP messages');
  }
 }
 try {
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) append(JSON.parse(trimmed));
  else {
   for (const event of text.replace(/\r\n?/g, '\n').split(/\n\n+/)) {
    const data = event.split('\n').filter(line => line.startsWith('data:'))
     .map(line => line.slice(5).replace(/^ /, '')).join('\n');
    if (data) append(JSON.parse(data));
   }
  }
 } catch { throw Error('Invalid HSP response'); }
 // Server request IDs are independent from client request IDs. Only response envelopes correlate.
 const matches = messages.filter(message => !Object.hasOwn(message, 'method') && Object.hasOwn(message, 'id') && message.id === id);
 if (matches.length !== 1) throw Error('Missing or ambiguous HSP response');
 const message = matches[0];
 if (Object.hasOwn(message, 'error')) {
  const error = message.error;
  if (!Object.hasOwn(message, 'result') && error && typeof error === 'object' && !Array.isArray(error) &&
      Number.isSafeInteger(error.code) && typeof error.message === 'string') {
   const failure = Error('HSP JSON-RPC error ' + error.code + ': ' + publicStatusText(error.message));
   failure.code = error.code;
   failure.source = 'JSON_RPC_ERROR';
   throw failure;
  }
  throw Error('HSP RPC failed');
 }
 if (Object.hasOwn(message, 'method') || !Object.hasOwn(message, 'result') || !message.result ||
     typeof message.result !== 'object' || Array.isArray(message.result)) throw Error('HSP RPC failed');
 if (message.result.isError) {
  const contents = message.result.content;
  const detail = Array.isArray(contents) ? contents.filter(x => x?.type === 'text' && typeof x.text === 'string').map(x => x.text).join(' ') : '';
  // Tool error text is reported, but never interpreted as a structured Gateway rejection code.
  throw Error('HSP tool failed' + (detail ? ': ' + publicStatusText(detail) : ''));
 }
 return message.result;
}
