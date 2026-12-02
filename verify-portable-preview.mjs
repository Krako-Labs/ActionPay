import {mkdtemp,copyFile,rm,readFile,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=dirname(fileURLToPath(import.meta.url));
const files=["preview.mjs","preview.html","preview.test.mjs","proof-cases.mjs","artifact-task.mjs","core.mjs"];
const dir=await realpath(await mkdtemp(join(tmpdir(),'hsk-portable-')));
try {
 for(const name of files) await copyFile(join(root,name),join(dir,name));
 const env={PATH:dirname(process.execPath)+':/usr/bin:/bin',HOME:dir,TMPDIR:dir,LANG:'C'};
 const flags=['--permission','--allow-fs-read='+dir,'--allow-net'];
 const p=spawnSync(process.execPath,[...flags,'--test','--test-isolation=none','preview.test.mjs'],{cwd:dir,env,encoding:'utf8',timeout:30000});
 if(p.status!==0) throw Error('portable preview test failed: '+p.stdout+' '+p.stderr);
 const negative="import fs from 'node:fs'; import {spawnSync} from 'node:child_process'; import assert from 'node:assert/strict'; assert.throws(()=>fs.readFileSync('/etc/hosts'),{code:'ERR_ACCESS_DENIED'}); assert.throws(()=>fs.writeFileSync('forbidden.txt','x'),{code:'ERR_ACCESS_DENIED'}); assert.throws(()=>spawnSync('/usr/bin/true'),{code:'ERR_ACCESS_DENIED'}); console.log('permission negative checks passed');";
 const q=spawnSync(process.execPath,[...flags,'--input-type=module','-e',negative],{cwd:dir,env,encoding:'utf8',timeout:10000});
 if(q.status!==0) throw Error('permission negative test failed: '+q.stdout+' '+q.stderr);
 const hashes={};for(const name of files)hashes[name]=createHash('sha256').update(await readFile(join(dir,name))).digest('hex');
 console.log(JSON.stringify({project:'ActionPay',node:process.version,files:hashes,previewTest:p.stdout,permissionCheck:q.stdout,network:'Network allowed for loopback test; not a network sandbox',mode:'FIXTURE_ONLY_NO_WALLET_NO_HSP'},null,2));
}finally{await rm(dir,{recursive:true,force:true})}
