const { clearTimeout } = require("node:timers");
// Admit in arrival order BEFORE cds.tx. The promise resumes in the caller's
// async context. Hand a slot directly to the oldest waiter, even on rollback.
class QueueTimeout extends Error {}
function capacity(poolMax, timeout = 0) {
  // Leave one connection for other CAP work when possible.
  const limit = Number.isSafeInteger(poolMax) && poolMax > 0 ? Math.max(1, poolMax - 1) : 8;
  const waiting = [];
  let active = 0;
  return async function run(fn) {
    if (active < limit) active++;
    else {
      const { queued } = require("./metrics");
      queued.add(1);
      try {
        await new Promise((resolve, reject) => {
          let timer;
          const enter = () => { clearTimeout(timer); resolve(); };
          waiting.push(enter);
          if (timeout) timer = setTimeout(() => {
            waiting.splice(waiting.indexOf(enter), 1);
            reject(new QueueTimeout("Admission timed out"));
          }, timeout);
        });
      }
      finally { queued.add(-1); }
    }
    try {
      return await fn();
    } finally {
      if (waiting.length) waiting.shift()();
      else active--;
    }
  };
}
module.exports = { capacity, QueueTimeout };
