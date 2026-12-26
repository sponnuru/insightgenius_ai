import {handlePhone} from '../lib/server/pendant.mjs';
import assert from 'node:assert/strict';
const request=()=>new Request('https://example.invalid/',{method:'POST',headers:{
  authorization:'Bearer '+'b'.repeat(64),'content-type':'application/json',accept:'application/x-ndjson'},
  body:JSON.stringify({op:'ask',payload:{text:'Help'}})});
const rpc=async(_,op)=>op==='state'?{goals:[]}:{ok:true};
const first='Review the next task.';
let release;
const gate=new Promise(resolve=>{ release=resolve; });
const res=await handlePhone(request(),rpc,async(_,ctx,signal,emit)=>{
  emit(first);emit(' Then');await gate;return first+' Then begin.';
});
const reader=res.body.getReader(), decode=async()=>JSON.parse(new TextDecoder().decode((await reader.read()).value));
assert.deepEqual(await decode(),{first});
release();
assert.deepEqual(await decode(),{reply:first+' Then begin.'});
const fail=await handlePhone(request(),rpc,async()=>{throw Error('secret')});
assert.ok((await fail.json()).error);
console.log('PASS early speech, final response, interrupted stream');
