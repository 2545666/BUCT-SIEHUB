const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createActivityOutbox } = require('./activity-outbox');
test('pending events survive failure and restart; replay retains IDs and original time', async t => {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'activity-outbox-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const rows=[{_id:'one',createdAt:'2026-11-13T01:00:00Z'}, {_id:'two',createdAt:'2026-11-13T01:00:01Z'}];
 const stored=new Map(); let fail=true;
 const deliver=async batch=>{for(const row of batch){if(!stored.has(row._id))stored.set(row._id,row);if(fail)throw new Error('lost connection after partial write');}};
 const first=createActivityOutbox(dir,deliver,()=>{});first.enqueue(rows);await first.drain();
 assert.equal(fs.readdirSync(dir).length,1);assert.equal(stored.size,1);
 fail=false;
 const restarted=createActivityOutbox(dir,deliver,()=>{});await restarted.drain();
 assert.equal(stored.size,2);assert.deepEqual(stored.get('one'),rows[0]);assert.equal(fs.readdirSync(dir).length,0);
 restarted.enqueue(rows);await restarted.drain();assert.equal(stored.size,2);
});
test('overlapping drains deliver a pending batch once', async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'activity-outbox-')); t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 let release; let calls=0;
 const box=createActivityOutbox(dir,async()=>{calls++;await new Promise(resolve=>{release=resolve;});});box.enqueue([{_id:'a'}]);
 const first=box.drain();await box.drain();assert.equal(calls,1);release();await first;assert.equal(fs.readdirSync(dir).length,0);
});
