# Parallel roundtrips and load testing

## Which runtime runs?

The framework keeps a request's state in class data, so one request is in
it at a time. The runtime's `outside( )` saves and restores that state
while an async app, a database call or an exit waits, so another roundtrip
runs meanwhile; framework code itself still runs exclusively. Both are part
of the runtime's host contract (`HOST_API`), which the plugin requires at
startup (`plugin/lib/runtime.js`) - there is no serial mode to switch
between, and no setting for it. Until 0.11 the published runtime held the
framework for the whole request, and the numbers of that mode below are
kept as the comparison.

Use multiple CAP instances with one shared database beyond what one process
gives. SQLite has a single connection in the test project, so roundtrips
take turns there whatever the runtime does: measure on PostgreSQL.

## Run the workload

Use an isolated, disposable PostgreSQL database. The test script runs
`cds-deploy` and creates test drafts. Configure the CAP connection using
`CDS_REQUIRES_DB_KIND=postgres` and the usual `CDS_REQUIRES_DB_CREDENTIALS_*`
environment variables, as in the PostgreSQL CI job. Add the driver in the
test checkout and run the test.

```sh
npm pkg set "dependencies.@cap-js/postgres=^3" --workspace test/project
npm install
npm run test:postgres
npm run bench:load -- 1 10 20
npm run bench:load -- 4 10 20
```

Arguments are the number of instances, measured requests per user and
minimum simulated I/O wait in milliseconds. There are 10, 50 and 100
concurrent users in succession. Each owns a draft, starts the app and
warms it with one event. The measured events wait 20–29 ms here.
Each user waits for the response, checks the toast, then continues on the
next instance. The run fails on an unexpected response. Percentiles use
nearest rank in milliseconds. Response bytes are decoded JSON. This is a
closed-loop HTTP test of the slow fixture, excluding browser rendering,
authentication provider latency and a production load balancer.

## Local observations

Node 22.22.2, PostgreSQL on localhost, pool max 10 per instance, acquire
timeout 1 s. The first two runs are baseline measurements before admission
control. The last three use the development build with admission control.
Other work on the machine varied between runs. Use these as examples of
the workload, not capacity guarantees.

| Runtime and process count | Users | Requests/s | p95 ms | p99 ms |
|---|---:|---:|---:|---:|
| Published × 1 | 10 | 15.6 | 713 | 747 |
| Published × 1 | 50 | 17.4 | 3853 | 4131 |
| Published × 1 | 100 | 20.7 | 5954 | 6330 |
| Published × 4 | 10 | 76.9 | 239 | 275 |
| Published × 4 | 50 | 75.3 | 952 | 1013 |
| Published × 4 | 100 | 76.8 | 1621 | 1869 |
| Development × 1, run 1 | 100 | 66.2 | 3677 | 4108 |
| Development × 1, run 2 | 100 | 108.1 | 1147 | 1168 |
| Development × 1, run 3 | 100 | 110.6 | 941 | 953 |

Before admission control, the development runtime intermittently returned
500 at 100 users when PostgreSQL pool acquisition timed out. Three full
runs with admission control completed without an error, 4,800 measured
requests combined. The queue moves waiting outside the database pool.
It still costs end-to-end latency. Choose `max_in_flight` from the measured
latency budget and client timeout. The default does not bound the backlog.

## Admission and observability

Set `cds.requires.cap2ui5.max_in_flight` to cap active plus waiting work.
Set `queue_timeout` in milliseconds to expire a waiter before cds.tx.
Both default to zero (disabled). An expired admission returns HTTP 503 with
Retry-After 1. This cannot cancel a running transaction. Size the two
limits from the measured tail latency of your workload. For example start a
load test with 32 in flight and 2000 ms maximum pool admission wait.

Import [the Grafana example](./grafana.json) with a default Prometheus data
source. Configure your application's OTel exporter for cumulative histograms
and adjust unit suffixes to the collector in use. Queue wait counts admitted
requests. Rejections include both limits. Compare runs at the same concurrency.
Keep overlap gated on the upstream session contract and isolation tests.

## Compare a release and a candidate

Dispatch CI twice at the same commit, once with the pinned runtime_version
and once with the proposed runtime_version. Download the postgres-load
artifacts. Each line in load.ndjson records one process count and user count,
including requests per second, p50, p95 and p99 in milliseconds, and the sum
of server RSS in KiB sampled at the end of the round. Compare the same
worker count, delay, user count and rounds. RSS is a snapshot, not peak usage.
Start at one user, then compare 10, 50 and 100. Recheck draft isolation and
restart recovery before adopting a faster runtime.
