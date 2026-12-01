import {ArtifactDevice,mockReceipt,expectedArtifactHash} from './artifact-task.mjs';
import {generateKeyPairSync} from 'node:crypto';
export function proofCases(index){
 const label=['Artifact before payment','Artifact after mock payment','Artifact replay','Artifact hash mismatch'][index];
 const {publicKey,privateKey}=generateKeyPairSync('ed25519'),d=new ArtifactDevice(':memory:',publicKey);
 try{
 const order={id:'fixture-order',expectedHash:index===3?'0'.repeat(64):expectedArtifactHash()};
 d.order(order);
 let result=null,first=null,receipt=null;
 if(index!==0){receipt=mockReceipt(order,'fixture-receipt',privateKey);d.credit(receipt);if(index===2)first=d.execute(order.id);}
 result=d.execute(order.id);
 return {label,order,receipt,first,result,baseline:'Ungated read-only job can run on request',guarded:{action:result?(result.match?'EXECUTED':'MISMATCH'):'BLOCKED'},evidenceMode:'MOCK_PAYMENT_REAL_FIXED_FILE_READ; ISOLATED_ORDER'};
 }finally{d.close()}
}
