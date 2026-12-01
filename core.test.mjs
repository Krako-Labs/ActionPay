import {test} from 'node:test';import assert from 'node:assert/strict';import {LocalDemo} from './core.mjs';
const order={id:'job-1',kind:'READ_SENSOR',payee:'fixture-seller',amount:10};
const receipt={id:'mock-1',simulated:true,status:'MOCK_CONFIRMED',orderId:order.id,payee:order.payee,amount:10};
const setup=()=>{const d=new LocalDemo();assert.ok(d.order(order));return d};
test('no action before payment',()=>assert.equal(setup().execute(order.id),null));
test('matched mock payment enables one task',()=>{const d=setup();assert.ok(d.credit(order.id,receipt));assert.equal(d.execute(order.id).simulated,true);assert.equal(d.execute(order.id),null)});
test('wrong amount, payee, status, unlabelled live receipt rejected',()=>{const d=setup();for(const p of [{amount:1},{payee:'other'},{status:'PENDING'},{simulated:false}])assert.equal(d.credit(order.id,{...receipt,...p}),false)});
test('duplicate order and receipt rejected',()=>{const d=setup();assert.equal(d.order(order),false);assert.ok(d.credit(order.id,receipt));assert.equal(d.credit(order.id,receipt),false)});
test('unsupported physical actuation rejected',()=>assert.equal(new LocalDemo().order({...order,kind:'UNRESTRICTED_ACTUATION'}),false));
