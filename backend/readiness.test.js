const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const app = require('./server');
const handler = app._router.stack.find(layer => layer.route?.path === '/api/ready').route.stack[0].handle;
test('readiness requires a working database and hides internal errors', async t => {
  const original = mongoose.connection.readyState;
  const originalDb = mongoose.connection.db;
  t.after(() => { mongoose.connection.readyState=original; mongoose.connection.db=originalDb; });
  for (const [state,fail,expected] of [[0,false,503],[1,true,503],[1,false,200]]) {
    mongoose.connection.readyState=state;
    mongoose.connection.db={admin:()=>({ping:async()=>{if(fail) throw new Error('secret database address');}})};
    const res={code:200,set(){},status(code){this.code=code;return this},json(body){this.body=body}};
    await handler({},res); assert.equal(res.code,expected); assert.equal(JSON.stringify(res.body).includes('secret'),false);
  }
});
