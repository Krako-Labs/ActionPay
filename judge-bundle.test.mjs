import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,appendFileSync,writeFileSync,unlinkSync,realpathSync,symlinkSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {exportBundle} from './export-judge-bundle.mjs';
test('private export runs from clean directory, refuses overwrite, and detects missing/extra/tampered files',()=>{
 const temp=realpathSync(mkdtempSync(join(tmpdir(),'hsk-judge-bundle-')));
 try{
  const out=join(temp,'bundle');
  const m=exportBundle(out);assert.equal(m.mode,'FIXTURE_ONLY');assert.throws(()=>exportBundle(out),{code:'EEXIST'});
  const env={PATH:dirname(process.execPath)+':/usr/bin:/bin',HOME:temp,TMPDIR:temp,LANG:'C'};
  const run=(args)=>spawnSync(process.execPath,args,{cwd:out,env,encoding:'utf8',timeout:30000});
  const verify=()=>run(['verify-bundle.mjs']);
  let p=verify();assert.equal(p.status,0,p.stderr);
  p=run(['--permission','--allow-fs-read='+out,'--allow-net','--test','--test-isolation=none','preview.test.mjs']);
  assert.equal(p.status,0,p.stdout+' '+p.stderr);
  const file=join(out,'preview.html'),original=readFileSync(file);appendFileSync(file,'tamper');assert.notEqual(verify().status,0);writeFileSync(file,original);
  const extra=join(out,'extra.txt');writeFileSync(extra,'unexpected');assert.notEqual(verify().status,0);unlinkSync(extra);
  unlinkSync(file);assert.notEqual(verify().status,0);
  symlinkSync(join(out,'README.md'),file);assert.notEqual(verify().status,0);unlinkSync(file);writeFileSync(file,original);
  assert.equal(verify().status,0);
  console.log(JSON.stringify({manifestFiles:Object.keys(m.sha256).length,checks:'clean runtime; existing destination; modified; extra; missing; symlink; restored',previewTest:p.stdout}));
 }finally{rmSync(temp,{recursive:true,force:true})}
});
