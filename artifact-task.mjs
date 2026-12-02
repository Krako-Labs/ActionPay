import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash,sign,verify} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
const kind='VERIFY_PROJECT_ARTIFACT';
const payload=r=>JSON.stringify(['ACTIONPAY-MOCK-V4',r.id,r.orderId,r.kind,r.payee,r.amount,r.expectedHash,r.status]);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(s);
export function mockReceipt(order,rid,key){const r={id:rid,orderId:order.id,kind,payee:'mock-device',amount:2,expectedHash:order.expectedHash,status:'MOCK_CONFIRMED'};return {...r,signature:sign(null,Buffer.from(payload(r)),key).toString('base64')}}
export class ArtifactDevice{
 constructor(path,key){this.key=key;this.db=new DatabaseSync(path);this.db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS artifact_jobs(id TEXT PRIMARY KEY, expected TEXT NOT NULL,state TEXT NOT NULL,receipt TEXT UNIQUE,result TEXT)")}
 close(){this.db.close()}
 order(o){if(!o||!id(o.id)||!hex(o.expectedHash))return false;return this.db.prepare("INSERT OR IGNORE INTO artifact_jobs(id,expected,state) VALUES(?,?,'ORDERED')").run(o.id,o.expectedHash).changes===1}
 getOrder(id){const row=this.db.prepare('SELECT id,expected,state FROM artifact_jobs WHERE id=?').get(id);return row?{id:row.id,expectedHash:row.expected,state:row.state}:null}
 listOrders(){return this.db.prepare('SELECT id,state FROM artifact_jobs ORDER BY rowid DESC LIMIT 100').all()}
 credit(r){if(!r||!id(r.id)||!id(r.orderId)||r.kind!==kind||r.payee!=='mock-device'||r.amount!==2||!hex(r.expectedHash)||r.status!=='MOCK_CONFIRMED')return false;try{if(!verify(null,Buffer.from(payload(r)),this.key,Buffer.from(r.signature,'base64')))return false}catch{return false}
 return this.db.prepare("UPDATE OR IGNORE artifact_jobs SET state='PAID_MOCK',receipt=? WHERE id=? AND expected=? AND state='ORDERED'").run(r.id,r.orderId,r.expectedHash).changes===1}
 execute(orderId){this.db.exec('BEGIN IMMEDIATE');try{const j=this.db.prepare("SELECT * FROM artifact_jobs WHERE id=? AND state='PAID_MOCK'").get(orderId);if(!j){this.db.exec('ROLLBACK');return null}
 // Fixed contest artifact only; no caller-controlled path, shell or actuation.
 const bytes=readFileSync(new URL('./core.mjs',import.meta.url));const actual=sha(bytes);const reading={orderId,receipt:j.receipt,kind,artifact:'core.mjs',bytes:bytes.length,expectedHash:j.expected,actualHash:actual,match:actual===j.expected,at:new Date().toISOString(),payment:'MOCK',task:'REAL_READ_ONLY_FILE_INTEGRITY'};
 const result={...reading,digest:sha(JSON.stringify(reading))};this.db.prepare("UPDATE artifact_jobs SET state='DONE_MOCK',result=? WHERE id=? AND state='PAID_MOCK'").run(JSON.stringify(result),orderId);this.db.exec('COMMIT');return result
 }catch(e){this.db.exec('ROLLBACK');throw e}}
 result(orderId){const r=this.db.prepare("SELECT result FROM artifact_jobs WHERE id=? AND state='DONE_MOCK'").get(orderId);return r?JSON.parse(r.result):null}
}
export const expectedArtifactHash=()=>sha(readFileSync(new URL('./core.mjs',import.meta.url)));
