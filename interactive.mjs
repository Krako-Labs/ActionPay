import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {cases} from './demo-cases.mjs';
import {proofCases} from './proof-cases.mjs';
export const labels=["Before mock payment","After mock payment","Replay same job","Artifact before payment","Artifact after mock payment","Artifact replay","Artifact hash mismatch"];
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ActionPay · Interactive local demo</title><style>body{margin:0;background:#101723;color:#eef2f8;font:16px system-ui}main{max-width:800px;margin:auto;padding:24px}h1{font-size:clamp(28px,6vw,44px);margin:8px 0}label,small{color:#b6c7dd}select,button{font:inherit;padding:12px;border-radius:8px;max-width:100%;color:#eef2f8;background:#27374c;border:1px solid #70849d}button{background:#e5ebf5;color:#17263b;cursor:pointer;font-weight:650}button:disabled{opacity:.6}section{margin:20px 0;padding:16px;border:1px solid #40516a;border-radius:10px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px}p{line-height:1.5}.note{color:#f4dca7}#decision{font-size:24px;font-weight:700}button:focus-visible,select:focus-visible{outline:3px solid #a7ebd0;outline-offset:3px}</style><main><small>HSK SEOUL 2026 · LOCAL DEMO</small><h1>ActionPay</h1><h2>Device service</h2><p>Execute an isolated mock-paid workflow with a real read-only volume measurement or fixed-file integrity check. Each run starts a new local fixture order.</p><p class="note">Local fixture execution only. No wallet, HSP or real transaction. No investment return claim.</p><label for="scenario">Scenario</label><p><select id="scenario"><option value="0">Before mock payment</option><option value="1">After mock payment</option><option value="2">Replay same job</option><option value="3">Artifact before payment</option><option value="4">Artifact after mock payment</option><option value="5">Artifact replay</option><option value="6">Artifact hash mismatch</option></select> <button id="run" type="button">Run scenario</button></p><section aria-live="polite"><small id="status">Ready</small><p id="decision">No run yet</p><p id="baseline"></p><p id="evidence-mode"></p><p id="reason"></p><details><summary>Inspect actual result and input</summary><pre id="proof"></pre></details></section><section aria-live="polite"><h2>Run current evidence</h2><p class="note">Run local AI intent and isolated fixed-file verification. Mock payment only; no external device or HSP.</p><button id="live-run" type="button">Execute mock-paid integrity task</button><p id="live-status">Not run yet</p><details><summary>Inspect current execution result</summary><pre id="live-proof"></pre></details></section></main><script>
const el=id=>document.getElementById(id);el('run').addEventListener('click',async()=>{el('run').disabled=true;el('status').textContent='Running local code';el('decision').textContent='';el('baseline').textContent='';el('evidence-mode').textContent='';el('reason').textContent='';el('proof').textContent='';try{const r=await fetch('/run/'+el('scenario').value,{method:'POST'});if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json();el('decision').textContent=j.result.guarded.action;el('baseline').textContent='Baseline: '+j.result.baseline;el('evidence-mode').textContent='Evidence: '+j.result.evidenceMode;el('reason').textContent=j.result.guarded.reason?'Reason: '+j.result.guarded.reason:'';el('proof').textContent=JSON.stringify(j,null,2);el('status').textContent='Completed · '+j.runId;}catch(e){el('status').textContent='Failed';el('decision').textContent=String(e);}finally{el('run').disabled=false;}});
el('live-run').addEventListener('click',async()=>{const b=el('live-run');b.disabled=true;el('live-status').textContent='Running current workflow…';el('live-proof').textContent='';try{const r=await fetch('/current-evidence',{method:'POST'});if(!r.ok)throw Error('HTTP '+r.status);const j=await r.json();el('live-proof').textContent=JSON.stringify(j,null,2);el('live-status').textContent='Completed read/local workflow · '+j.runId;}catch(e){el('live-status').textContent='Unavailable — no execution claim · '+String(e);}finally{b.disabled=false;}});</script></html>`;
const exec=promisify(execFile);
export async function currentEvidence(){
 const {stdout}=await exec(process.execPath,[fileURLToPath(new URL('./intent-task.mjs',import.meta.url))],{cwd:fileURLToPath(new URL('.',import.meta.url)),timeout:150000,maxBuffer:512000});
 const v=JSON.parse(stdout);if(!v||typeof v!=='object'||Array.isArray(v))throw Error('invalid result');return v;
}
export function makeServer(runCurrent=currentEvidence){
 let busy=false;
 return createServer(async(req,res)=>{
  const send=(code,type,body)=>{res.writeHead(code,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff'});res.end(body)};
  const expected='127.0.0.1:'+req.socket.localPort;
  if(req.headers.host!==expected|| (req.headers.origin && req.headers.origin!=='http://'+expected))return send(403,'text/plain','Local origin only');
  if(req.method==='GET'&&req.url==='/')return send(200,'text/html; charset=utf-8',page);
  if(req.method==='POST'&&req.url==='/current-evidence'){
   if(busy)return send(409,'text/plain','Current workflow already running');
   busy=true;try{const result=await runCurrent();return send(200,'application/json',JSON.stringify({runId:randomUUID(),at:new Date().toISOString(),mode:'CURRENT_READ_OR_LOCAL_WORKFLOW_NO_REAL_PAYMENT_OR_TRADE',result}));}catch{return send(503,'text/plain','Current workflow unavailable');}finally{busy=false;}
  }
  const m=/^\/run\/(\d)$/.exec(req.url);
  if(req.method!=='POST'||!m||Number(m[1])>=labels.length)return send(404,'text/plain','Unknown route');
  try{const i=Number(m[1]);const result=i<3?cases()[i]:proofCases(i-3);return send(200,'application/json',JSON.stringify({runId:randomUUID(),at:new Date().toISOString(),mode:'LOCAL_FIXTURE_EXECUTION',result:{...result,evidenceMode:result.evidenceMode||'MOCK_PAYMENT_REAL_READ_ONLY_HOST_TASK'}}));}catch{return send(500,'text/plain','Local execution failed')}
 });
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){const s=makeServer();s.listen(Number(process.env.PORT||0),'127.0.0.1',()=>console.log('http://127.0.0.1:'+s.address().port));}
