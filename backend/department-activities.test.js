const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { canRead, operation, installActivities } = require('./department-activities');
const scope = { organization: 'student_union', department: 'student_rights' };
const leader = { role: 'superadmin', memberRole: 'department_lead', positionTitle: 'department_head', ...scope };
const chair = { role: 'superadmin', memberRole: 'presidium', positionTitle: 'presidium_member', managedDepartments: [scope] };
test('department activity permissions reject volunteers and unmanaged departments', () => {
  assert.ok(canRead(leader, scope)); assert.ok(canRead(chair, scope)); assert.ok(canRead({ isUltimateAdmin: true }, scope));
  assert.equal(canRead({ ...leader, memberRole: 'volunteer', role: 'admin' }, scope), false);
  assert.equal(canRead(chair, { ...scope, department: 'new_media' }), false);
  assert.equal(canRead(leader, { ...scope, department: 'new_media' }), false);
});
test('personal actions, ordinary reads and the activity feed are excluded', () => {
  for (const [method, originalUrl] of [['POST', '/api/auth/login'], ['PUT', '/api/my/profile'], ['GET', '/api/siebridge/courses'], ['GET', '/api/hub/departments/a/b/activities']]) assert.equal(operation({ method, originalUrl }), null);
  assert.equal(operation({ method: 'GET', originalUrl: '/api/siebridge/resources/123/download?file=0' }), '下载课程资料');
});
test('query limits leaders to volunteers; successful operations record only safe metadata', async () => {
  let handler, observed, rows;
  const model = { find(query) { observed = query; return { sort(){return this}, skip(){return this}, limit(){return this}, lean: async () => [] }; }, countDocuments: async () => 0, insertMany: async value => {rows=value;} };
  function Schema() { this.index = () => {}; } Schema.Types = { ObjectId: String };
  const track = installActivities({ app: { get(path, auth, fn) { handler=fn; } }, mongoose: { Schema, Types: { ObjectId: class {} }, model: () => model }, outbox: { enqueue(value) { rows=value; }, drain: async()=>{}, start(){} }, authenticate() {} });
  const response = { set(){}, json(){}, status(){return this} };
  await handler({ user: leader, params: scope, query: {} }, response); assert.equal(observed.memberRole, 'volunteer');
  await handler({ user: chair, params: scope, query: {} }, response); assert.equal(observed.memberRole, undefined);
  const res = new EventEmitter(); res.statusCode=200;
  const req = { user: {...leader, _id: 'actor'}, params: {...scope,id:'object'}, method:'DELETE', originalUrl:'/api/hub/departments/student_union/student_rights/files/object', body:{password:'secret'}, res };
  track(req); track(req); res.emit('finish');
  assert.equal(rows.length,1); assert.equal(rows[0].target,'object'); assert.equal(JSON.stringify(rows).includes('secret'),false);
  rows=null; const failed = new EventEmitter(); failed.statusCode=403; track({...req,activityTracked:false,res:failed}); failed.emit('finish'); assert.equal(rows,null);
});
test('legacy performance writes are tracked only with validated server scopes', () => {
  const { scopesFor } = require('./department-activities');
  for (const [method,path] of [['POST','/api/admin/performance'],['POST','/api/admin/performance/calibrate'],['DELETE','/api/admin/performance/123']]) {
    const req = {method,originalUrl:path,params:{},body:scope};
    assert.ok(operation(req)); assert.deepEqual(scopesFor(req), []);
    req.activityScopes=[scope,scope]; assert.deepEqual(scopesFor(req),[scope]);
  }
});
