// Read-only QA token balance. No signer, approval or transaction method is exposed.
const endpoint = 'https://testnet.hsk.xyz';
const nativeFetch = globalThis.fetch.bind(globalThis);
const address = x => typeof x === 'string' && /^0x[0-9a-f]{40}$/i.test(x) && !/^0x0{40}$/i.test(x);
const quantity = x => typeof x === 'string' && /^0x(?:0|[1-9a-f][0-9a-f]*)$/i.test(x);
const hash = x => typeof x === 'string' && /^0x[0-9a-f]{64}$/i.test(x);
const ensure = (ok, message) => { if (!ok) throw Error(message); };
let sequence = 0;
// Local preflight policy, not a Gateway quote lifetime: do not sign against a stale chain head.
const maxBlockAgeSeconds = 120n;
const allowedClockSkewSeconds = 5n;
function freshBlock(block, observedAt = Date.now()) {
 ensure(quantity(block?.timestamp), 'Balance block timestamp is unavailable');
 const seconds = BigInt(block.timestamp), current = BigInt(Math.floor(observedAt / 1000));
 ensure(seconds <= current + allowedClockSkewSeconds && current - seconds <= maxBlockAgeSeconds, 'Balance block is stale or in the future');
 return new Date(Number(seconds) * 1000).toISOString();
}

async function rpc(method, params) {
 const id = ++sequence;
 const response = await nativeFetch(endpoint, {
  method: 'POST', headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({jsonrpc: '2.0', id, method, params}),
  redirect: 'error', signal: AbortSignal.timeout(10000),
 });
 ensure(response.ok, 'QA balance RPC HTTP ' + response.status);
 const text = await response.text();
 ensure(text.length < 100000, 'QA balance RPC response too large');
 const result = JSON.parse(text);
 ensure(result?.jsonrpc === '2.0' && result.id === id && !result.error && Object.hasOwn(result, 'result'), 'QA balance RPC failed');
 return result.result;
}

async function readBalance(call, source, {chainId, tokenAddress, payer}) {
 ensure(chainId === 133 && address(tokenAddress) && address(payer), 'Exact QA chain, token and payer are required');
 const chain = await call('eth_chainId', []);
 ensure(quantity(chain) && BigInt(chain) === 133n, 'QA balance RPC returned the wrong chain');
 const block = await call('eth_getBlockByNumber', ['latest', false]);
 ensure(quantity(block?.number) && hash(block?.hash), 'QA balance block is unavailable');
 freshBlock(block);
 const [code, balance] = await Promise.all([
  call('eth_getCode', [tokenAddress, block.number]),
  call('eth_call', [{to: tokenAddress, data: '0x70a08231' + payer.slice(2).toLowerCase().padStart(64, '0')}, block.number]),
 ]);
 ensure(typeof code === 'string' && /^0x(?:[0-9a-f]{2})+$/i.test(code), 'Configured token has no bytecode at the balance block');
 ensure(typeof balance === 'string' && /^0x[0-9a-f]{64}$/i.test(balance), 'Malformed token balance');
 const check = await call('eth_getBlockByNumber', [block.number, false]);
 ensure(check?.number === block.number && hash(check?.hash) && check.hash.toLowerCase() === block.hash.toLowerCase() && check.timestamp === block.timestamp, 'Balance block changed during the read');
 const observedAt = Date.now(), blockTimestamp = freshBlock(block, observedAt);
 return {source, chainId, tokenAddress, payer, balanceRaw: BigInt(balance).toString(),
  blockNumber: block.number, blockHash: block.hash, blockTimestamp, observedAt: new Date(observedAt).toISOString()};
}

export const readQaTokenBalance = request => readBalance(rpc, 'QA_RPC_READ_ONLY', request);

// Injected RPCs are fixtures by construction. They cannot become a live HSP adapter.
export function fixtureQaTokenBalanceReader(call) {
 ensure(typeof call === 'function', 'Fixture balance RPC callback is required');
 return request => readBalance(call, 'FIXTURE_ONLY', request);
}
