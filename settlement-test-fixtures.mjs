import {cartDigest,taskContentId} from './hsp-settlement.mjs';
import {expectedArtifactHash} from './artifact-task.mjs';
export function fixture(id='order-one',tx='a'.repeat(64)) {
  const order={id,expectedHash:expectedArtifactHash(),flowId:'flow-'+id,paymentRequestId:'payment-'+id,
    merchant:'Krako',chainId:133,network:'hashkey-testnet',symbol:'USDC',decimals:6,protocol:'eip3009',
    payer:'0x'+'1'.repeat(40),payee:'0x'+'2'.repeat(40),tokenAddress:'0x'+'3'.repeat(40),tokenTotalRaw:'2010000'};
  order.contentId=taskContentId(order);
  const cartmandate={contents:{id:order.contentId,task:'VERIFY_PROJECT_ARTIFACT',expectedHash:order.expectedHash},merchant:'Krako'};
  order.cartDigest=cartDigest(cartmandate);
  const storedOrder={payment_request_id:order.paymentRequestId,cart_mandate_id:order.contentId,merchant_name:'Krako',
    method_data:[{chain_id:133,network:order.network,contract_address:order.tokenAddress,pay_to:order.payee}],
    payment_amount:{currency:'USD',value:'2'},status:'payment-finalized',base_fee:'0',gas_fee_configs:[],cartmandate};
  const response={merchant_name:'Krako',expected_merchant_name:'Krako',payment_request_id:order.paymentRequestId,
    flow_id:order.flowId,status:'payment-finalized',attribution_verified:true,
    payment:{gas_fee_advanced:false,status:'payment-finalized',flow_id:order.flowId,payment_request_id:order.paymentRequestId,
      chain:'eip155:133',network:order.network,token:'USDC',extra_protocol:'eip3009',token_address:order.tokenAddress,
      payer_address:order.payer,to_pay_address:order.payee,content_id:order.contentId,amount:'2.010000',pay_amount:'2.01',
      tx_signature:'0x'+tx}};
  return {order,storedOrder,response};
}
