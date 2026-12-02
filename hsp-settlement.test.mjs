import test from 'node:test';
import assert from 'node:assert/strict';
import {decimalRaw,inspectSettlement,validateOrder,cartDigest} from './hsp-settlement.mjs';
import {fixture} from './settlement-test-fixtures.mjs';
test('exact decimal arithmetic preserves raw approval including gas',()=>{
  assert.equal(decimalRaw('9007199254740993.000001',6),'9007199254740993000001');
  for(const value of ['2.0000001','2e0','-1','NaN',2,'02.1'])assert.throws(()=>decimalRaw(value,6));
  const f=fixture();assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).status,'FINALIZED');
  f.response.payment.pay_amount='2';assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).reason,'FINALIZED_AMOUNT_MISMATCH');
});
test('safe and timeout stay pending; failure and unknown status never authorize execution',()=>{
  for(const status of ['payment-required','payment-submitted','payment-verified','payment-processing','payment-timeout','payment-included','payment-safe']){
    const f=fixture();f.response.status=status;
    assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).status,'PENDING');
  }
  const f=fixture();f.response.status='payment-failed';assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).status,'FAILED');
  f.response.status='confirmed';assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).status,'HOLD');
});
test('merchant/order/task/asset/payer/recipient and transaction are all bound',()=>{
  const changes=[
    f=>f.response.attribution_verified=false,f=>f.response.merchant_name='Other',f=>f.response.expected_merchant_name='Other',
    f=>f.response.flow_id='other',f=>f.response.payment_request_id='other',f=>f.storedOrder.payment_request_id='other',
    f=>f.storedOrder.cartmandate.contents.expectedHash='0'.repeat(64),f=>f.storedOrder.method_data[0].pay_to='0x'+'9'.repeat(40),
    ...['status','flow_id','payment_request_id','chain','network','token','extra_protocol','token_address','payer_address','to_pay_address','content_id','tx_signature'].map(k=>f=>f.response.payment[k]='other'),
    f=>delete f.response.payment.amount,f=>delete f.response.payment.pay_amount,f=>delete f.response.payment.gas_fee_advanced
  ];
  for(const mutate of changes){const f=fixture();mutate(f);assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).status,'HOLD');}
});
test('local order commitment rejects a different task and unsupported protocol',()=>{
  const f=fixture();assert.throws(()=>validateOrder({...f.order,expectedHash:'f'.repeat(64)}));
  assert.throws(()=>validateOrder({...f.order,protocol:'permit2'}));
});

test('stored cart identity must agree even if the altered cart digest is re-approved',()=>{
  for(const replacement of ['another-cart',undefined]){
    const f=fixture();f.storedOrder.cart_mandate_id=replacement;
    assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).reason,'ORDER_COMMITMENT_MISMATCH');
  }
  const f=fixture();f.storedOrder.cartmandate.contents.id='different-task';
  f.order.cartDigest=cartDigest(f.storedOrder.cartmandate);
  assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).reason,'ORDER_COMMITMENT_MISMATCH');
});

test('stored payment methods use identical binding for flat and wrapped gateway forms',()=>{
 const f=fixture();f.storedOrder.method_data=f.storedOrder.method_data.map(data=>({supported_methods:'https://www.x402.org/',data}));
 assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).status,'FINALIZED');
 f.storedOrder.method_data[0].data.pay_to='0x'+'9'.repeat(40);
 assert.equal(inspectSettlement(f.order,f.storedOrder,f.response).reason,'ORDER_METHOD_MISMATCH');
});
