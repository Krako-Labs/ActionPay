import {DatabaseSync} from 'node:sqlite';
import {statfsSync} from 'node:fs';
import {verify,sign,generateKeyPairSync,createHash} from 'node:crypto';
import {pathToFileURL,fileURLToPath} from 'node:url';
const kind='READ_PROJECT_VOLUME_CAPACITY',path=fileURLToPath(new URL('.',import.meta.url));
const payload=r=>JSON.stringify(['actionpay-v3-MOCK',r.id,r.orderId,r.payee,r.amount,r.kind,r.status]);
export class Device{
 constructor(db,key){this.key=key;this.db=new DatabaseSync(db);this.db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,state TEXT NOT NULL,receipt TEXT UNIQUE,result TEXT)")}
 close(){this.db.close()}
 order(id){if(typeof id!=='string'||!id||id.length>80)return false;return this.db.prepare("INSERT OR IGNORE INTO jobs(id,state) VALUES(?,'ORDERED')").run(id).changes===1}
 credit(r){if(!r||typeof r.id!=='string'||!r.id||typeof r.orderId!=='string'||r.payee!=='mock-device'||r.amount!==2||r.kind!==kind||r.status!=='MOCK_CONFIRMED')return false;try{if(!verify(null,Buffer.from(payload(r)),this.key,Buffer.from(r.signature,'base64')))return false}catch{return false}return this.db.prepare("UPDATE OR IGNORE jobs SET state='PAID_MOCK',receipt=? WHERE id=? AND state='ORDERED'").run(r.id,r.orderId).changes===1}
 execute(id){this.db.exec('BEGIN IMMEDIATE');try{const j=this.db.prepare("SELECT receipt FROM jobs WHERE id=? AND state='PAID_MOCK'").get(id);if(!j){this.db.exec('ROLLBACK');return null}const s=statfsSync(path,{bigint:true});const reading={kind,orderId:id,receipt:j.receipt,mode:'REAL_READ_ONLY_DEVICE_TASK / MOCK PAYMENT',totalBytes:String(s.blocks*s.bsize),availableBytes:String(s.bavail*s.bsize),at:new Date().toISOString()};const result={...reading,digest:createHash('sha256').update(JSON.stringify(reading)).digest('hex')};this.db.prepare("UPDATE jobs SET state='DONE_MOCK',result=? WHERE id=? AND state='PAID_MOCK'").run(JSON.stringify(result),id);this.db.exec('COMMIT');return result}catch(e){this.db.exec('ROLLBACK');throw e}}
 result(id){const r=this.db.prepare("SELECT result FROM jobs WHERE id=? AND state='DONE_MOCK'").get(id);return r?JSON.parse(r.result):null}
}
export function fixtureReceipt(id,key,orderId='order-1'){const r={id,orderId,payee:'mock-device',amount:2,kind,status:'MOCK_CONFIRMED'};return {...r,signature:sign(null,Buffer.from(payload(r)),key).toString('base64')}}
export function observe(){const {publicKey,privateKey}=generateKeyPairSync('ed25519');const d=new Device(':memory:',publicKey);try{d.order('order-1');const before=d.execute('order-1'),credited=d.credit(fixtureReceipt('receipt-1',privateKey)),result=d.execute('order-1'),replay=d.execute('order-1'),retrieved=d.result('order-1');return {before,credited,result,replay,retrieved,limit:'Filesystem capacity is real device telemetry, not an external physical sensor; no actual payment.'}}finally{d.close()}}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)console.log(JSON.stringify(observe(),null,2));

