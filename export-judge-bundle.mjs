import {mkdirSync,readFileSync,writeFileSync,lstatSync,copyFileSync,readdirSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const root=dirname(fileURLToPath(import.meta.url));
const project="ActionPay";
const files=["preview.mjs", "preview.html", "preview.test.mjs", "proof-cases.mjs", "artifact-task.mjs", "core.mjs"];
const digest=b=>createHash('sha256').update(b).digest('hex');
const instructions='# '+project+' — private judge preview candidate\n\nNode.js 26. No dependencies to install.\n\n1. Run `node verify-bundle.mjs`.\n2. Run `node --test preview.test.mjs`.\n3. Run `node preview.mjs` and open the printed loopback URL.\n\nOnly fixed fixture scenarios are exposed. Actual project logic runs locally. No live order, trade, HSP payment, wallet access or deployment. No public release or license grant is implied. The digest list checks accidental corruption, not publisher identity or authenticity.\n';
const verifySource=`import {readFileSync,lstatSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const expected=${JSON.stringify([...files,'README.md','verify-bundle.mjs'].sort())};
const m=JSON.parse(readFileSync(join(root,'manifest.json'),'utf8'));
if(m.project!==${JSON.stringify(project)}||m.mode!=='FIXTURE_ONLY'||JSON.stringify(Object.keys(m.sha256).sort())!==JSON.stringify(expected))throw Error('Manifest mismatch');
if(JSON.stringify(readdirSync(root).sort())!==JSON.stringify([...expected,'manifest.json'].sort()))throw Error('Unexpected/missing file');
for(const name of expected){const p=join(root,name);if(!lstatSync(p).isFile())throw Error('Not a regular file: '+name);if(createHash('sha256').update(readFileSync(p)).digest('hex')!==m.sha256[name])throw Error('Hash mismatch: '+name);}
console.log('Verified '+m.project+' ('+expected.length+' files; fixture only)');
`;
export function exportBundle(destination){
 if(!destination)throw Error('Supply a new destination directory');
 const out=resolve(destination);
 // Exclusive creation: no overwriting, merging, or following existing directory symlinks.
 mkdirSync(out,{mode:0o700});
 for(const name of files){
  const source=join(root,name);
  if(!lstatSync(source).isFile())throw Error('Not a regular source file: '+name);
  copyFileSync(source,join(out,name));
 }
 writeFileSync(join(out,'README.md'),instructions,{flag:'wx'});
 writeFileSync(join(out,'verify-bundle.mjs'),verifySource,{flag:'wx'});
 const sha256={};for(const name of [...files,'README.md','verify-bundle.mjs'].sort())sha256[name]=digest(readFileSync(join(out,name)));
 const manifest={project,mode:'FIXTURE_ONLY',sha256};
 writeFileSync(join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 return manifest;
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){console.log(JSON.stringify(exportBundle(process.argv[2]),null,2));}
