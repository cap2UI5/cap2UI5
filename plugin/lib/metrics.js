// The application's OpenTelemetry SDK chooses exporters. Never label by user, draft or request data.
const { metrics } = require("@opentelemetry/api");
const { performance } = require("node:perf_hooks");
const meter = metrics.getMeter("@cap2ui5/cds-plugin");
const ms = name => meter.createHistogram("cap2ui5." + name, { unit: "ms" });
const elapsed = ms("roundtrip.duration");
const wait = ms("queue.wait");
const active = meter.createUpDownCounter("cap2ui5.roundtrips.active");
const queued = meter.createUpDownCounter("cap2ui5.queue.depth");
const rejected = meter.createCounter("cap2ui5.roundtrips.rejected");
const size = meter.createHistogram("cap2ui5.draft.size", { unit: "By" });
meter.createObservableGauge("cap2ui5.process.rss", { unit: "By" })
  .addCallback(result => result.observe(process.memoryUsage.rss()));

async function timed(admit, fn) {
  const started = performance.now();
  active.add(1);
  try {
    await admit(() => {
      wait.record(performance.now() - started);
      return fn();
    });
  } finally {
    active.add(-1);
    elapsed.record(performance.now() - started);
  }
}
module.exports = { timed, queued, rejected, size };
