import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {canonical,validateOrder,inspectSettlement,makeHspReadResolver} from './hsp-settlement.mjs';
const sha = value=>createHash('sha256').update(value).digest('hex');
const fixedRead = ()=>readFileSync(new URL('./core.mjs',import.meta.url));
const token=Symbol('service construction');
class TaskService {
  #db; #resolve; #read; #mode;
  constructor(construction,path,mode,resolve,read) {
    if(construction!==token)throw Error('Use service factory');
    this.#mode=mode;this.#resolve=resolve;this.#read=read;
    this.#db=new DatabaseSync(path);
    this.#db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
    this.#db.exec("CREATE TABLE IF NOT EXISTS settlement_meta(mode TEXT PRIMARY KEY); CREATE TABLE IF NOT EXISTS settled_jobs(id TEXT PRIMARY KEY,spec TEXT NOT NULL,flow TEXT UNIQUE NOT NULL,payment TEXT UNIQUE NOT NULL,content TEXT UNIQUE NOT NULL,state TEXT NOT NULL,tx TEXT UNIQUE,settlement TEXT,result TEXT);");
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const modes=this.#db.prepare('SELECT mode FROM settlement_meta').all();
      if(modes.length===0)this.#db.prepare('INSERT INTO settlement_meta(mode) VALUES(?)').run(mode);
      else if(modes.length!==1||modes[0].mode!==mode)throw Error('Fixture/live database mismatch');
      this.#db.exec('COMMIT');
    }catch(e){this.#db.exec('ROLLBACK');this.#db.close();throw e;}
  }
  close(){this.#db.close();}
  register(spec) {
    const order=validateOrder(spec);
    return this.#db.prepare("INSERT OR IGNORE INTO settled_jobs(id,spec,flow,payment,content,state) VALUES(?,?,?,?,?,'AWAITING_PAYMENT')").run(order.id,canonical(order),order.flowId,order.paymentRequestId,order.contentId).changes===1;
  }
  state(id) {
    const row=this.#db.prepare('SELECT id,state,tx,result FROM settled_jobs WHERE id=?').get(id);
    return row ? {...row,mode:this.#mode,result:row.result?JSON.parse(row.result):null} : null;
  }
  async reconcile(id) {
    const row=this.#db.prepare('SELECT * FROM settled_jobs WHERE id=?').get(id);
    if(!row)return {status:'HOLD',reason:'UNKNOWN_ORDER',mode:this.#mode};
    if(row.state==='PAID'||row.state==='DONE')return {status:row.state,mode:this.#mode};
    const order=JSON.parse(row.spec);
    let verified;
    try {const read=await this.#resolve(order);verified=inspectSettlement(order,read.storedOrder,read.response);}
    catch{return {status:'HOLD',reason:'SETTLEMENT_UNAVAILABLE',mode:this.#mode};}
    if(verified.status!=='FINALIZED')return {...verified,mode:this.#mode};
    this.#db.exec('BEGIN IMMEDIATE');
    try{
      const current=this.#db.prepare('SELECT state FROM settled_jobs WHERE id=?').get(id);
      if(current.state==='PAID'||current.state==='DONE'){this.#db.exec('COMMIT');return {status:current.state,mode:this.#mode};}
      const changed=this.#db.prepare("UPDATE OR IGNORE settled_jobs SET state='PAID',tx=?,settlement=? WHERE id=? AND state='AWAITING_PAYMENT'").run(verified.txHash,JSON.stringify(verified),id).changes;
      this.#db.exec('COMMIT');
      return changed?{status:'PAID',mode:this.#mode,payment:verified}:{status:'HOLD',reason:'RECEIPT_ALREADY_USED',mode:this.#mode};
    }catch(e){this.#db.exec('ROLLBACK');throw e;}
  }
  execute(id) {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const row=this.#db.prepare("SELECT * FROM settled_jobs WHERE id=? AND state='PAID'").get(id);
      if(!row){this.#db.exec('ROLLBACK');return null;}
      const spec=JSON.parse(row.spec);
      // Safe read only. No user-controlled path, shell, external device or arbitrary action.
      // A crash before commit may repeat this harmless read; exactly one result is committed.
      const bytes=this.#read(),actualHash=sha(bytes);
      const value={orderId:id,kind:'VERIFY_PROJECT_ARTIFACT',artifact:'core.mjs',expectedHash:spec.expectedHash,
        actualHash,bytes:bytes.length,match:actualHash===spec.expectedHash,payment:this.#mode,
        settlement:JSON.parse(row.settlement),at:new Date().toISOString()};
      const result={...value,digest:sha(canonical(value))};
      this.#db.prepare("UPDATE settled_jobs SET state='DONE',result=? WHERE id=? AND state='PAID'").run(JSON.stringify(result),id);
      this.#db.exec('COMMIT');return result;
    }catch(e){this.#db.exec('ROLLBACK');throw e;}
  }
  result(id){return this.state(id)?.result??null;}
}
export function createHspTaskService(path) {
  return new TaskService(token,path,'HSP_QA',makeHspReadResolver(),fixedRead);
}
// Injected fixtures can never open or credit an HSP-mode database.
export function createFixtureTaskService(path,{resolve,read=fixedRead}) {
  if(typeof resolve!=='function'||typeof read!=='function')throw Error('Fixture functions required');
  return new TaskService(token,path,'FIXTURE_HSP_SCHEMA',resolve,read);
}
