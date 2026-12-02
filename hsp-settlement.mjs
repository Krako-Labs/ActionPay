import {createHash} from 'node:crypto';

export const HSP_QA_ENDPOINT = 'https://mcp-qa.hashkeymerchant.com/';
const nativeFetch = globalThis.fetch.bind(globalThis);
const address = value => typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value);
const sameAddress = (a,b) => address(a) && address(b) && a.toLowerCase() === b.toLowerCase();
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(value);
const sha = value => createHash('sha256').update(value).digest('hex');
export function canonical(value) {
  if (value === null || ['string','boolean'].includes(typeof value)) return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype)
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k)+':'+canonical(value[k])).join(',') + '}';
  throw Error('Unsupported commitment value');
}
export const cartDigest = cart => sha(canonical(cart));
export const taskContentId = order => 'actionpay-' + sha(canonical({id:order.id,kind:'VERIFY_PROJECT_ARTIFACT',artifact:'core.mjs',expectedHash:order.expectedHash}));
export function decimalRaw(value,decimals) {
  if (typeof value !== 'string' || value.length > 100 || !/^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(value) || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw Error('Invalid token amount');
  const [whole,fraction=''] = value.split('.');
  if (fraction.length > decimals) throw Error('Excess token precision');
  return (BigInt(whole) * (10n ** BigInt(decimals)) + BigInt(fraction.padEnd(decimals,'0') || '0')).toString();
}
export function validateOrder(order) {
  if (!order || !identifier(order.id) || !/^[0-9a-f]{64}$/.test(order.expectedHash || '') ||
      !identifier(order.flowId) || !identifier(order.paymentRequestId) || order.merchant !== 'Krako' ||
      order.chainId !== 133 || order.network !== 'hashkey-testnet' || order.decimals !== 6 ||
      !['USDC','USDT'].includes(order.symbol) || !['eip3009','permit2'].includes(order.protocol) ||
      !address(order.payer) || !address(order.payee) || !address(order.tokenAddress) ||
      typeof order.tokenTotalRaw !== 'string' || !/^[1-9][0-9]{0,77}$/.test(order.tokenTotalRaw) ||
      !/^[0-9a-f]{64}$/.test(order.cartDigest || '') || order.contentId !== taskContentId(order)) throw Error('Invalid approved task/payment binding');
  if(order.paymentDetailsId!==undefined&&!identifier(order.paymentDetailsId))throw Error('Invalid payment details ID');
  if ((order.symbol === 'USDC' && order.protocol !== 'eip3009') || (order.symbol === 'USDT' && order.protocol !== 'permit2')) throw Error('Unsupported payment protocol');
  return JSON.parse(canonical(order));
}

// Schema source: official HSP QA tools/list, captured 2026-12-03 08:12 KST.
// This pure validator does not authorize a task. Only the service-owned resolver can credit it.
export function inspectSettlement(order,storedOrder,response) {
  validateOrder(order);
  const hold = reason => ({status:'HOLD',reason});
  if (!storedOrder || storedOrder.payment_request_id !== order.paymentRequestId || storedOrder.merchant_name !== order.merchant ||
      storedOrder.cart_mandate_id !== order.contentId || storedOrder.cartmandate?.contents?.id !== order.contentId) return hold('ORDER_COMMITMENT_MISMATCH');
  try { if(cartDigest(storedOrder.cartmandate) !== order.cartDigest)return hold('ORDER_COMMITMENT_MISMATCH'); }
  catch { return hold('ORDER_COMMITMENT_MISMATCH'); }
  const methods = Array.isArray(storedOrder.method_data)?storedOrder.method_data.map(m=>m?.data||m):storedOrder.method_data;
  if (!Array.isArray(methods) || methods.filter(m => m?.chain_id === order.chainId && m.network === order.network &&
      sameAddress(m.contract_address,order.tokenAddress) && sameAddress(m.pay_to,order.payee)).length !== 1) return hold('ORDER_METHOD_MISMATCH');
  if (!response || response.merchant_name !== order.merchant || response.expected_merchant_name !== order.merchant ||
      response.attribution_verified !== true || response.flow_id !== order.flowId ||
      response.payment_request_id !== order.paymentRequestId) return hold('PAYMENT_ATTRIBUTION_MISMATCH');
  const pending = ['payment-required','payment-submitted','payment-verified','payment-processing','payment-timeout','payment-included','payment-safe'];
  if (pending.includes(response.status)) return {status:'PENDING',gatewayStatus:response.status,reason:'FINALITY_REQUIRED'};
  if (response.status === 'payment-failed') return {status:'FAILED',gatewayStatus:response.status,reason:'PAYMENT_FAILED'};
  if (response.status !== 'payment-finalized') return hold('UNKNOWN_PAYMENT_STATUS');
  const p = response.payment;
  if (!p || p.status !== response.status || p.flow_id !== order.flowId || p.payment_request_id !== order.paymentRequestId ||
      p.chain !== 'eip155:'+order.chainId || p.network !== order.network || p.token !== order.symbol ||
      p.extra_protocol !== order.protocol || !sameAddress(p.token_address,order.tokenAddress) ||
      !sameAddress(p.payer_address,order.payer) || !sameAddress(p.to_pay_address,order.payee) ||
      p.content_id !== order.contentId || (order.paymentDetailsId!==undefined&&p.request_id!==order.paymentDetailsId) || typeof p.gas_fee_advanced !== 'boolean' ||
      !/^0x[0-9a-f]{64}$/i.test(p.tx_signature || '')) return hold('FINALIZED_BINDING_MISMATCH');
  try {
    if (decimalRaw(p.amount,order.decimals) !== order.tokenTotalRaw ||
        decimalRaw(p.pay_amount,order.decimals) !== order.tokenTotalRaw) return hold('FINALIZED_AMOUNT_MISMATCH');
  } catch { return hold('FINALIZED_AMOUNT_INVALID'); }
  return {status:'FINALIZED',gatewayStatus:response.status,txHash:p.tx_signature.toLowerCase(),
    flowId:order.flowId,paymentRequestId:order.paymentRequestId,contentId:order.contentId,
    chainId:order.chainId,tokenAddress:order.tokenAddress.toLowerCase(),tokenTotalRaw:order.tokenTotalRaw,
    merchant:order.merchant,payer:order.payer.toLowerCase(),payee:order.payee.toLowerCase()};
}
function messageFrom(body,id) {
  let messages;
  try {
    messages = body.trim().startsWith('{') ? [JSON.parse(body)] : body.split(/\r?\n\r?\n/).flatMap(event => {
      const data = event.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n');
      return data ? [JSON.parse(data)] : [];
    });
  } catch { throw Error('Invalid HSP response'); }
  const matches = messages.filter(m=>m?.jsonrpc==='2.0' && m.id===id);
  if (matches.length!==1 || matches[0].error || !matches[0].result || matches[0].result.isError) throw Error('HSP response rejected');
  return matches[0].result;
}
function toolBody(result) {
  if (result.structuredContent && typeof result.structuredContent === 'object') return result.structuredContent;
  const text = result.content?.filter(x=>x.type==='text');
  if (text?.length!==1) throw Error('Ambiguous HSP tool response');
  return JSON.parse(text[0].text);
}

// No caller-supplied endpoint, fetcher, response JSON or live/fixture switch.
export function makeHspReadResolver() {
 return async order => {
  let session,seq=0;
  async function rpc(method,params,notification=false) {
    if (process.env.HSP_QA_READ_ONLY_CONFIRMED !== '1') throw Error('HSP QA read-only access not enabled');
    const id = notification ? undefined : ++seq;
    const headers = {'Content-Type':'application/json',Accept:'application/json, text/event-stream','MCP-Protocol-Version':'2025-03-26'};
    if (session) headers['Mcp-Session-Id']=session;
    const response = await nativeFetch(HSP_QA_ENDPOINT,{method:'POST',headers,redirect:'error',
      signal:AbortSignal.timeout(12000),body:JSON.stringify({jsonrpc:'2.0',method,params,...(notification?{}:{id})})});
    if (!response.ok) throw Error('HSP read unavailable');
    session=response.headers.get('mcp-session-id') || session;
    const body=await response.text();
    if (body.length>2000000) throw Error('HSP response too large');
    return notification ? null : messageFrom(body,id);
  }
    const init=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'actionpay-settlement-readonly',version:'1.0'}});
    if(init.protocolVersion!=='2025-03-26')throw Error('Unreviewed HSP protocol');
    await rpc('notifications/initialized',{},true);
    const storedOrder=toolBody(await rpc('tools/call',{name:'get_order',arguments:{flow_id:order.flowId}}));
    const response=toolBody(await rpc('tools/call',{name:'query_payment',arguments:{flow_id:order.flowId,expected_merchant_name:order.merchant}}));
    return {storedOrder,response};
  };
}
