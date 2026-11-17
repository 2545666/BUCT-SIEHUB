const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function createActivityOutbox(directory, deliver, onError = console.error) {
  let running = false;
  let timer;
  function enqueue(rows) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const filename = path.join(directory, `${crypto.randomUUID()}.json`);
    const fd = fs.openSync(`${filename}.tmp`, 'wx', 0o600);
    try { fs.writeFileSync(fd, JSON.stringify(rows)); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(`${filename}.tmp`, filename);
  }
  async function drain() {
    if (running) return;
    running = true;
    try {
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      const files = fs.readdirSync(directory).filter(name => name.endsWith('.json'));
      for (const name of files) {
        const filename = path.join(directory, name);
        try {
          const rows = JSON.parse(fs.readFileSync(filename, 'utf8'));
          await deliver(rows);
          fs.unlinkSync(filename);
        } catch (error) { onError('部门动态待重试', error.message); }
      }
    } finally { running = false; }
  }
  return { enqueue, drain, start() { if (!timer) { void drain().catch(onError); timer = setInterval(() => { void drain().catch(onError); }, 10000); timer.unref(); } }, stop() { clearInterval(timer); timer = null; } };
}
module.exports = { createActivityOutbox };
