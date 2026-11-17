const test = require('node:test');
const assert = require('node:assert/strict');
const { readSemesterPolicy, freezeSemesterPolicy } = require('./semester-policy');
test('semester snapshot survives policy changes and isolates departments and semesters', async () => {
 const stored = new Map();
 const Model={findById:key=>({lean:async()=>stored.get(key)}),findOneAndUpdate:(q,u)=>({lean:async()=>{if(!stored.has(q._id)) stored.set(q._id,{_id:q._id,...structuredClone(u.$setOnInsert)});return stored.get(q._id);}})};
 const scope={organization:'student_union',department:'student_rights',semester:'2026-1'};
 const original={version:1,dimensions:[{key:'work',maxScore:100},{key:'bonus',maxScore:5}]};
 const changed={version:2,dimensions:[{key:'other',maxScore:80}]};
 assert.deepEqual(await readSemesterPolicy(Model,scope,original),original); assert.equal(stored.size,0);
 const first=await freezeSemesterPolicy(Model,scope,original);
 const again=await freezeSemesterPolicy(Model,scope,changed);
 assert.deepEqual(again,first); assert.deepEqual((await readSemesterPolicy(Model,scope,changed)).dimensions,original.dimensions);
 assert.deepEqual(await readSemesterPolicy(Model,{...scope,semester:'2026-2'},changed),changed);
 assert.deepEqual(await readSemesterPolicy(Model,{...scope,department:'new_media'},changed),changed);
});
