import {createHash,randomUUID} from 'node:crypto';
import {expectedArtifactHash} from './artifact-task.mjs';
import {check} from './hsp-readiness.mjs';
import {pathToFileURL} from 'node:url';
// Pre-payment task specification only. Never uses the existing mock payment path.
export function preview(request,expectedHash,config,now=Date.now()){
 const hold=reason=>({mode:'LOCAL_TASK_CART_PREVIEW_ONLY',status:'HOLD',reason,payment:'NOT_EXECUTED',task:'NOT_EXECUTED'});
 if(request!=='verify integrity of core.mjs'||!(/^[a-f0-9]{64}$/.test(expectedHash||'')))return hold('unsupported task');
 if(config?.chainId!==133||config.network!=='hashkey-testnet'||config.paymentStatus!=='NOT_EXECUTED'||!Number.isFinite(Date.parse(config.at))||!Number.isSafeInteger(now)||Date.parse(config.at)>now||now-Date.parse(config.at)>60000)return hold('QA config unavailable or stale');
 const tokens=Array.isArray(config.tokens)?config.tokens.filter(t=>t?.symbol==='USDC'&&t.protocol==='eip3009'&&t.decimals===6&&typeof t.address==='string'&&/^0x[0-9a-f]{40}$/i.test(t.address)):[];
 const token=tokens.length===1?tokens[0]:null;
 if(!token)return hold('unsupported token');
 const id='actionpay-'+randomUUID(),taskDigest=createHash('sha256').update(JSON.stringify([id,'VERIFY_PROJECT_ARTIFACT','core.mjs',expectedHash])).digest('hex');
 return {mode:'LOCAL_TASK_CART_PREVIEW_ONLY',status:'AWAITING_RECIPIENT_CONFIRMATION',merchant:'Krako',orderId:id,paymentRequestId:id+'-pay',taskDigest,item:'Fixed artifact integrity '+taskDigest,expectedHash,chainId:133,network:config.network,token:token.symbol,contract:token.address,protocol:token.protocol,recipient:null,payer:null,amountUSD:null,expiresAt:new Date(now+120000).toISOString(),payment:'NOT_EXECUTED',task:'NOT_EXECUTED',note:'Task specification only. No live order or execution. Local artifact hash is a catalog commitment, not a paid receipt.'};
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){const c=await check();console.log(JSON.stringify(preview('verify integrity of core.mjs',expectedArtifactHash(),c),null,2))}
