// Admit in arrival order BEFORE cds.tx. The promise resumes in the caller's
// async context. Hand a slot directly to the oldest waiter, even on rollback.
function capacity(poolMax) {
  // Leave one connection for other CAP work when possible.
  const limit = Number.isSafeInteger(poolMax) && poolMax > 0 ? Math.max(1, poolMax - 1) : 8;
  const waiting = [];
  let active = 0;
  return async function run(fn) {
    if (active < limit) active++;
    else {
      const { queued } = require("./metrics");
      queued.add(1);
      try { await new Promise(resolve => waiting.push(resolve)); }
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
module.exports = { capacity };
