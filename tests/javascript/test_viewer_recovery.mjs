import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProgressQueue} from '../../static/cloud/viewer-progress.mjs';

const run={id:'run',seq:0,accepted:0,elapsed_ms:0,target:20,status:'active',calibrated:1};
function medium() {
  const db=new Map();
  return {get length(){return db.size;},key:i=>[...db.keys()][i],
    setItem:(k,v)=>db.set(k,v),getItem:k=>db.get(k),removeItem:k=>db.delete(k)};
}
const open=(storage,scope='channel-a',current=run)=>{
  const q=createProgressQueue();
  q.restore(scope,current,storage);
  return q;
};
const confirm=async p=>({run:{id:p.run_id,seq:p.sequence,accepted:p.count}});

test('a close before send and a lost acknowledgement recover only outstanding items',async()=>{
  const db=medium(), q=open(db);
  q.enqueue(run,0,0,1200);
  q.enqueue(run,0,0,2400,'first');
  assert.equal(db.length,2);
  await assert.rejects(q.drain(async()=>{throw Error('offline');},assert.fail));
  assert.equal(open(db).count,2);
  const resumed=open(db,'channel-a',{...run,seq:1,accepted:1,elapsed_ms:1200});
  assert.equal(db.length,1);
  await resumed.drain(p=>{
    assert.deepEqual(p,{run_id:'run',sequence:2,count:2,elapsed_ms:2400,invite_id:'first'});
    return confirm(p);
  },()=>{});
  assert.equal(db.length,0);
});
test('account isolation, expiry and explicit sign out',()=>{
  for(const end of [null,{...run,status:'completed'},{...run,id:'another'},{...run,calibrated:0}]){
    const db=medium();
    open(db).enqueue(run,0,0,1100);
    const b=open(db,'channel-b');
    assert.equal(b.count,null);
    b.enqueue(run,0,0,2500);
    assert.equal(open(db,'channel-a',end).count,null);
    assert.equal(db.length,1);
    b.clear();
    assert.equal(db.length,0);
  }
});
test('corruption and gaps cannot manufacture credits or arbitrary POST fields',async()=>{
  const db=medium(),q=open(db);
  q.enqueue(run,0,0,2000);
  q.enqueue(run,0,0,3000);
  q.enqueue(run,0,0,4000);
  db.setItem(db.key(0),JSON.stringify({...JSON.parse(db.getItem(db.key(0))),coins:1000,user_id:'someone'}));
  db.setItem(db.key(1),'invalid');
  const recovered=open(db);
  assert.equal(recovered.count,1);
  assert.ok(recovered.warning);
  await recovered.drain(p=>{
    assert.deepEqual(p,{run_id:'run',sequence:1,count:1,elapsed_ms:2000});
    return confirm(p);
  },()=>{});
  assert.equal(db.length,0);
});
test('unavailable storage keeps the in-memory retry path and surfaces a warning',async()=>{
  const q=open({...medium(),setItem(){throw Error('quota');}});
  assert.ok(q.enqueue(run,0,0,2000));
  assert.match(q.warning,/storage unavailable/);
  await q.drain(confirm,()=>{});
  assert.equal(q.count,null);
});

test('transient errors preserve pending reps while permanently rejected reps do not loop',async()=>{
  for (const status of [400,409,429,503]) {
    const db=medium(), q=open(db);
    q.enqueue(run,0,0,1500);
    const reject=async()=>{throw Object.assign(Error('refused'),{status});};
    await assert.rejects(q.drain(reject,assert.fail));
    assert.equal(open(db).count,[400,409].includes(status)?null:1);
  }
});

test('an early arrival keeps its original capture time for retry',async()=>{
  const db=medium(), q=open(db);
  q.enqueue(run,0,0,1000);
  await assert.rejects(q.drain(async()=>{throw Object.assign(Error('early'),{status:409,code:'retry_progress'});},assert.fail));
  assert.equal(open(db).count,1);
});
