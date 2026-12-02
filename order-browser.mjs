import {createServer} from 'node:http';import {randomUUID,generateKeyPairSync,createPrivateKey,createPublicKey} from 'node:crypto';import {mkdtempSync,rmSync,mkdirSync,existsSync,readFileSync,writeFileSync,statSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,isAbsolute} from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import {ArtifactDevice,mockReceipt,expectedArtifactHash} from './artifact-task.mjs';
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ActionPay · Order lifecycle</title><style>body{font:16px system-ui;max-width:780px;margin:auto;padding:24px;background:#101723;color:#eef2f8}button{padding:12px;margin:4px;border-radius:8px;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere}section{border:1px solid #65788a;border-radius:10px;padding:16px}p{line-height:1.5}</style><h1>ActionPay · Order lifecycle</h1><p>One order, four operations. A fixed local file is inspected only after a mock receipt. No wallet, HSP or real payment.</p><section><button id="create">1. Create order</button><button id="execute">2. Execute task</button><button id="credit">3. Register mock receipt</button><button id="result">4. Recover result</button><p id="order">No order</p><p id="status" aria-live="polite">Ready</p><pre id="output"></pre></section><script>
let order=null;const el=id=>document.getElementById(id);for(const name of ['create','execute','credit','result'])el(name).onclick=async()=>{try{for(const n of ['create','execute','credit','result'])el(n).disabled=true;const r=await fetch(name==='create'?'/order':'/order/'+order+'/'+name,{method:'POST'});const j=await r.json();if(name==='create'&&j.id)order=j.id;el('order').textContent=order||'No order';el('status').textContent=j.state;el('output').textContent=JSON.stringify(j,null,2)}catch(e){el('status').textContent='Failed'}finally{for(const n of ['create','execute','credit','result'])el(n).disabled=false}};
fetch('/orders').then(r=>r.json()).then(j=>{if(j.orders?.length){order=j.orders[0].id;el('order').textContent=order;el('status').textContent='Recovered '+j.orders[0].state;}}).catch(()=>{el('status').textContent='Order recovery unavailable'});
</script></html>`;
export function makeOrderServer({stateDir}={}){
 const persistent=stateDir!==undefined;
 if(persistent&&(!isAbsolute(stateDir)||typeof stateDir!=='string'))throw Error('Absolute state directory required');
 const dir=persistent?stateDir:mkdtempSync(join(tmpdir(),'actionpay-order-ui-'));
 mkdirSync(dir,{recursive:true,mode:0o700});
 const db=join(dir,'order.sqlite'),keyPath=join(dir,'mock-private.pem');
 if(!existsSync(keyPath)){
  if(existsSync(db))throw Error('Persistent mock signer missing; existing orders preserved');
  const pair=generateKeyPairSync('ed25519');
  try{writeFileSync(keyPath,pair.privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600,flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}
 }
 if((statSync(keyPath).mode&0o077)!==0)throw Error('Mock signer permissions must be private');
 const privateKey=createPrivateKey(readFileSync(keyPath)),publicKey=createPublicKey(privateKey);
 const init=new ArtifactDevice(db,publicKey);init.close();
 const server=createServer((req,res)=>{
  const send=(code,body)=>{res.writeHead(code,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(body))};
  const expected='127.0.0.1:'+req.socket.localPort;
  if(req.headers.host!==expected||(req.headers.origin&&req.headers.origin!=='http://'+expected))return send(403,{state:'ORIGIN_BLOCKED'});
  if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"});return res.end(page)}
  if(req.method==='POST'&&(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0))return send(400,{state:'BODY_BLOCKED'});
  if(req.method!=='POST'&&!(req.method==='GET'&&req.url==='/orders'))return send(404,{state:'UNKNOWN_ROUTE'});
  const device=new ArtifactDevice(db,publicKey);
  try{
   if(req.method==='GET')return send(200,{orders:device.listOrders(),persistence:persistent?'PERSISTENT':'TEMPORARY',payment:'MOCK'});
   if(req.url==='/order'){
    if(device.listOrders().length>=100)return send(429,{state:'ORDER_LIMIT'});
    const order={id:randomUUID(),expectedHash:expectedArtifactHash()};
    if(!device.order(order))throw Error('order failed');
    return send(200,{id:order.id,state:'ORDERED',payment:'MOCK'});
   }
   const m=/^\/order\/([a-f0-9-]{36})\/(credit|execute|result)$/.exec(req.url);
   const order=m?device.getOrder(m[1]):null;
   if(!order)return send(404,{state:'UNKNOWN_ORDER'});
   if(m[2]==='credit')return send(200,{id:order.id,state:device.credit(mockReceipt(order,'mock-'+order.id,privateKey))?'PAID_MOCK':'CREDIT_BLOCKED',payment:'MOCK'});
   const value=m[2]==='execute'?device.execute(order.id):device.result(order.id);
   return send(200,{id:order.id,state:value?(m[2]==='execute'?'EXECUTED':'RECOVERED'):'BLOCKED',value,payment:'MOCK'});
  }catch{return send(500,{state:'LOCAL_FAILURE'})}finally{device.close()}
 });
 if(!persistent)server.on('close',()=>rmSync(dir,{recursive:true,force:true}));
 return server;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 const stateDir=process.env.ACTIONPAY_STATE_DIR||fileURLToPath(new URL('./.actionpay-state',import.meta.url));
 const server=makeOrderServer({stateDir});server.listen(Number(process.env.PORT||0),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
}
