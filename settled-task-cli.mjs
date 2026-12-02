import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHspTaskService} from './settled-task.mjs';

// Local operator interface. No wallet, order creation, signing or payment submission.
export async function run(args) {
  const [operation,path,input,...extra]=args;
  if(extra.length || !['register','query','execute','result'].includes(operation) || !path || !input)
    throw Error('Usage: node settled-task-cli.mjs register|query|execute|result DATABASE ORDER_JSON_OR_ID');
  const service=createHspTaskService(path);
  try {
    if(operation==='register')return {registered:service.register(JSON.parse(readFileSync(input,'utf8'))),mode:'LOCAL_ORDER_BINDING_ONLY',payment:'NOT_SUBMITTED'};
    if(operation==='query')return await service.reconcile(input);
    if(operation==='execute')return {result:service.execute(input),state:service.state(input)};
    return {result:service.result(input),state:service.state(input)};
  }finally{service.close();}
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  try{console.log(JSON.stringify(await run(process.argv.slice(2)),null,2));}catch(e){console.error(e.message);process.exitCode=1;}
}
