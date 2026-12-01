export class LocalDemo {
 constructor(){this.orders=new Map();this.receipts=new Set();}
 order(o){if(!o.id||o.kind!=='READ_SENSOR'||!o.payee||!Number.isSafeInteger(o.amount)||o.amount<=0||this.orders.has(o.id))return false;this.orders.set(o.id,{...o,state:'ORDERED'});return true;}
 credit(id,r){const o=this.orders.get(id);if(!o||o.state!=='ORDERED'||r.simulated!==true||r.status!=='MOCK_CONFIRMED'||r.orderId!==id||r.payee!==o.payee||r.amount!==o.amount||!r.id||this.receipts.has(r.id))return false;this.receipts.add(r.id);o.state='PAID_MOCK';return true;}
 execute(id){const o=this.orders.get(id);if(!o||o.state!=='PAID_MOCK')return null;o.state='DONE_MOCK';return {orderId:id,simulated:true,result:'fixture sensor reading'};}
}
