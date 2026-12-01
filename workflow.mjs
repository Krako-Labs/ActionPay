import {DatabaseSync} from 'node:sqlite';import {verify} from 'node:crypto';import {uptime} from 'node:os';
export const receiptPayload=r=>JSON.stringify(['actionpay-MOCK-only-v2',r.id,r.orderId,r.payee,r.amount,r.status,r.simulated]);
export class Seller{
 constructor(path,fixtureVerifier){this.key=fixtureVerifier;this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS job(id TEXT PRIMARY KEY,payee TEXT NOT NULL,amount INTEGER NOT NULL,kind TEXT NOT NULL,state TEXT NOT NULL,receipt TEXT UNIQUE,result TEXT)")}
 close(){this.db.close()}
 order(o){if(!o||typeof o.id!=='string'||!o.id||typeof o.payee!=='string'||!o.payee||!Number.isSafeInteger(o.amount)||o.amount<=0||o.kind!=='READ_HOST_UPTIME')return false;return this.db.prepare("INSERT OR IGNORE INTO job(id,payee,amount,kind,state) VALUES(?,?,?,?,'ORDERED')").run(o.id,o.payee,o.amount,o.kind).changes===1}
 credit(r){if(!r||r.simulated!==true||r.status!=='MOCK_CONFIRMED'||typeof r.id!=='string'||!r.id||typeof r.orderId!=='string'||typeof r.payee!=='string'||!Number.isSafeInteger(r.amount)||r.amount<=0)return false;try{if(!verify(null,Buffer.from(receiptPayload(r)),this.key,Buffer.from(r.signature,'base64')))return false}catch{return false}
 return this.db.prepare("UPDATE OR IGNORE job SET state='PAID_MOCK',receipt=? WHERE id=? AND payee=? AND amount=? AND state='ORDERED'").run(r.id,r.orderId,r.payee,r.amount).changes===1}
 execute(id){if(typeof id!=='string')return null;this.db.exec('BEGIN IMMEDIATE');try{const j=this.db.prepare("SELECT id FROM job WHERE id=? AND state='PAID_MOCK' AND kind='READ_HOST_UPTIME'").get(id);if(!j){this.db.exec('ROLLBACK');return null}
 // No device mutation. Real OS uptime measurement, NOT a physical sensor.
 const reading=uptime();const result={orderId:id,payment:'MOCK',task:'REAL_READ_ONLY_HOST_UPTIME',seconds:reading,at:new Date().toISOString()};
 this.db.prepare("UPDATE job SET state='DONE_MOCK',result=? WHERE id=? AND state='PAID_MOCK'").run(JSON.stringify(result),id);this.db.exec('COMMIT');return result}catch(e){this.db.exec('ROLLBACK');throw e}}
}
