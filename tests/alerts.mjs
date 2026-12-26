import {handlePhone} from '../lib/server/pendant.mjs';
import assert from 'node:assert/strict';
const key='a'.repeat(64);
const id=crypto.randomUUID();
let calls=0;
async function send(op,payload,auth=key){
  return handlePhone(new Request('https://example.invalid/api/pendant',{method:'POST',
    headers:{authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify({op,payload})}),
    async(k,operation,data)=>{
      calls++;
      assert.equal(k,key);
      assert.equal(op,operation);
      assert.deepEqual(data,payload);
      return op==='nextAlert'?{id,message:'Test'}:{ok:true};
    },()=>{throw Error('Unexpected Claude call')});
}
assert.equal((await send('nextAlert',{},'')).status,401);
assert.equal((await send('ackAlert',{})).status,400);
assert.equal((await send('nextAlert',{member:id})).status,400);
assert.equal((await send('enqueue',{message:'fake'})).status,400);
assert.equal(calls,0);
assert.deepEqual(await (await send('nextAlert',{})).json(),{id,message:'Test'});
assert.deepEqual(await (await send('ackAlert',{id})).json(),{ok:true});
assert.equal(calls,2);
console.log('PASS phone alert fetch, acknowledgment and invalid commands');
