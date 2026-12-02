import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {proofCases} from './proof-cases.mjs';

export const allowed=[3, 4, 5, 6];
const html=readFileSync(new URL('./preview.html',import.meta.url),'utf8');
export function makePreview(){
 return createServer((req,res)=>{
  const send=(status,type,body)=>{res.writeHead(status,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",'referrer-policy':'no-referrer'});res.end(body)};
  const host='127.0.0.1:'+req.socket.localPort;
  if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!=='http://'+host))return send(403,'text/plain','Local origin only');
  if(req.method==='GET'&&req.url==='/')return send(200,'text/html; charset=utf-8',html);
  const m=/^\/run\/([0-9])$/.exec(req.url);
  if(req.method!=='POST'||!m||!allowed.includes(Number(m[1])))return send(404,'text/plain','Unknown route');
  if(req.headers['transfer-encoding']||Number(req.headers['content-length']||0)!==0)return send(400,'text/plain','No request body accepted');
  try{const i=Number(m[1]);const result=proofCases(i-3);return send(200,'application/json',JSON.stringify({runId:randomUUID(),scenarioId:i,mode:'ISOLATED_FIXTURE_PREVIEW',result:{...result,evidenceMode:result.evidenceMode||'MOCK_PAYMENT_REAL_FIXED_FILE_READ'}}))}catch{return send(500,'text/plain','Fixture failed')}
 });
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){const s=makePreview();s.listen(Number(process.env.PORT||0),'127.0.0.1',()=>console.log('http://127.0.0.1:'+s.address().port));}
