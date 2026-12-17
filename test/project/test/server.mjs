// The test project's CAP server, and the abap2UI5 wire to talk to it.
// Shared by the tests and the cold test.
//
// Two ways to have the server:
//   serve( ) - IN this process, with cds.test: how a CAP project tests itself,
//              and the path a consumer's own cds.test suite takes through the
//              plugin. The default for a test about what the route answers.
//   boot( )  - as a CHILD process with an environment of its own: for a test
//              about the process - a start that fails, a restart, a
//              production profile, a setting only the environment can set,
//              or what the log says while the server starts.
import cds from "@sap/cds";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";

export const TEST_PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVE = createRequire(import.meta.url).resolve("@sap/cds/bin/serve.js", { paths: [TEST_PROJECT] });

/** Ports fetch( ) REFUSES to connect to, whatever is listening on them. The
 *  WHATWG "bad port" list is baked into undici, so a server that starts
 *  perfectly well on one of them answers every request with
 *
 *    TypeError: fetch failed   [cause]: Error: bad port
 *
 *  Eleven of them fall inside the range below - measured in CI, where a
 *  cold-test run drew 6000 and died between two green steps with an error that
 *  reads like anything except a port number. Roughly one boot in two hundred,
 *  so it surfaces as an occasional red run naming nothing.
 *
 *  The list is NOT maintained by hand against documentation: ports.test.mjs
 *  scans the whole range and fails if this set is not exactly what fetch( )
 *  refuses. The first hand-written version of it missed 6679. */
export const BAD_PORTS = new Set([
  5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697,
]);

/** A port in [5000, 7000) that fetch( ) will actually talk to. */
export function freePort() {
  for (;;) {
    const p = 5000 + Math.floor(Math.random() * 2000);
    if (!BAD_PORTS.has(p)) return p;
  }
}

/** The test project served in this process by cds.test, for the test file that
 *  calls it - at its top level, because cds.test registers the hooks that
 *  start the server before the file's tests and stop it after them. `out( )`
 *  is what was logged during the current test (cds.test.log( ) clears it
 *  before each one). */
export function serve() {
  const log = cds.test.log();
  // on SQLite its own database, in memory: test files run in parallel
  // processes, and one SQLite file shared by all of them refuses a
  // transaction that reads and then writes while another process writes
  // ("database is locked"). PostgreSQL (npm run test:postgres) takes them all.
  const t = SQLITE ? cds.test(TEST_PROJECT, "--in-memory") : cds.test(TEST_PROJECT);
  return {
    get url() { return `${t.url}/rest/root/z2ui5`; },
    get port() { return Number(new URL(t.url).port); },
    out: () => log.output,
  };
}

/** whether the suite runs on SQLite, the project's own database - not on
 *  the PostgreSQL of npm run test:postgres */
export const SQLITE = (process.env.CDS_REQUIRES_DB_KIND ?? "sqlite") === "sqlite";

/** The database the children of THIS test process share: a copy of the
 *  deployed db.sqlite, made on first use and removed on exit. One per test
 *  file, because the files run in parallel and a roundtrip is a transaction -
 *  on one shared SQLite file a transaction that reads and then writes is
 *  refused while another process writes ("database is locked"). The children
 *  of one file share it, so a restart finds what the killed process wrote. */
let childDb;
function childDatabase() {
  if (!childDb) {
    childDb = path.join(os.tmpdir(), `cap2ui5-test-${process.pid}.sqlite`);
    fs.copyFileSync(path.join(TEST_PROJECT, "db.sqlite"), childDb);
    process.once("exit", () => fs.rmSync(childDb, { force: true }));
  }
  return childDb;
}

/** A fresh server on a fresh port. It is started detached, in a process group
 *  of its own, so kill( ) takes the whole group - nothing keeps listening.
 *  `root` is the project it serves: this one, examples/bookshop, or a fixture project inside
 *  this repository, which finds CAP and the plugin in the workspace.
 *
 *  Without `port` the OS picks a free one (PORT=0) and it is read from CAP's
 *  "server listening" line: twenty files boot in parallel, and a port drawn
 *  at random collides now and then. The OS hands out ephemeral ports, above
 *  every port fetch( ) refuses. `port` is for a restart on the same address. */
export async function boot(label, { port = 0, env = {}, root = TEST_PROJECT } = {}) {
  const db = root === TEST_PROJECT && SQLITE ? { CDS_REQUIRES_DB_CREDENTIALS_URL: childDatabase() } : {};
  const p = spawn(process.execPath, [SERVE], {
    cwd: root,
    env: { ...process.env, PORT: String(port), ...db, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (out += d));
  const kill = (signal = "SIGKILL") => { try { process.kill(-p.pid, signal); } catch { /* already gone */ } };
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    const listening = /server listening on[^\n]*?:\/\/[^:/\s']+:(\d+)/.exec(out);
    if (listening) {
      const at = Number(listening[1]);
      return { port: at, url: `http://127.0.0.1:${at}/rest/root/z2ui5`, out: () => out, kill, label, seconds: i + 1 };
    }
    if (p.exitCode !== null) throw new Error(`${label} died:\n${out.slice(-1500)}`);
  }
  kill();
  throw new Error(`${label} never started:\n${out.slice(-1500)}`);
}

/** Until `re` is in the server's log - out( ) of serve( ) or boot( ) - for a
 *  test that needs one roundtrip to be inside main( ) before it sends the
 *  next: two requests sent one after the other can arrive the other way
 *  round. Throws after `ms`. */
export async function logged(server, re, ms = 10000) {
  for (const end = Date.now() + ms; !re.test(server.out());) {
    if (Date.now() > end) throw new Error(`not in the log after ${ms} ms: ${re}`);
    await sleep(20);
  }
}

/** One abap2UI5 roundtrip. No id = app start; with id = the follow-up event.
 *  `search` is more of the page's query on a start, "&lgn=0001". */
export async function post(url, { app, id = "", event = "", model = {}, user, args = [], headers: extra = {}, search = "" } = {}) {
  const body = { value: { S_FRONT: {
    ID: id, APP: app, EVENT: event, T_EVENT_ARG: args,
    ORIGIN: "http://127.0.0.1", PATHNAME: "/rest/root/z2ui5",
    SEARCH: id ? "" : `?app_start=${app}${search}`, HASH: "", CONFIG: {} },
    XX: {}, MODEL: model } };
  const headers = { "Content-Type": "application/json", ...extra };
  if (user) headers.Authorization = "Basic " + Buffer.from(`${user}:`).toString("base64");   // mocked users, no password
  const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* an error page, not a wire envelope */ }
  return { status: r.status, headers: r.headers, text, json };
}

// What a response says, as protocol 3 carries it (abap2UI5/protocol): the
// screen in S_FRONT.VIEWS - one entry per slot the roundtrip changes,
// { XML, OPT } to display it or { DESTROY: true } to take it down - and what
// to do on it in S_FRONT.ACTIONS. A section that says nothing is absent.

/** The slots a response changes: { MAIN: { XML, OPT }, POPUP: { DESTROY: true }, ... }. */
export const views = (r) => r?.json?.S_FRONT?.VIEWS ?? {};
/** The view XML a response displays into a slot, or undefined. */
export const viewXml = (r, slot = "MAIN") => views(r)[slot]?.XML;
/** The front-end actions of a response, in order. */
export const actions = (r) => r?.json?.S_FRONT?.ACTIONS ?? [];
/** The first action of a response, for logs and assertions. */
export const action = (r) => actions(r)[0] ?? null;

// The app state, which abap2UI5 made KEEP routing after 1.152.0
// (abap2UI5#3217): app_state_set_active( ) answers S_FRONT.NAV
// { setNavRouting: "KEEP" } instead of { setAppStateActive: true }, and
// app_state_get_href( ) the route #/app/<CLASS>/<DRAFT> instead of
// #/z2ui5-xapp-state=<DRAFT>. The suite runs on the runtime the plugin pins
// and on one built from upstream's main (ci.yml), so the runtime decides:
// only a client up to 1.152.0 still writes the former link. Once the pin is
// a release after 1.152.0, actions.test.mjs fails and names this to delete.
let keep;
/** Whether the runtime's app state is KEEP routing (after abap2UI5 1.152.0). */
export function appStateKeep() {
  if (keep === undefined) {
    const { dir } = createRequire(import.meta.url)("@cap2ui5/cds-plugin/lib/runtime").locate();
    const client = path.join(dir, "output", "project", "z2ui5_cl_ui5_client.clas.mjs");
    keep = !fs.readFileSync(client, "utf8").includes("z2ui5-xapp-state");
  }
  return keep;
}
/** The URL intent app_state_set_active( ) answers in S_FRONT.NAV. */
export const appStateNav = () => (appStateKeep() ? { setNavRouting: "KEEP" } : { setAppStateActive: true });
/** The hash of the link app_state_get_href( ) hands out for `app`'s draft `id`,
 *  as a regular expression source; `id` defaults to any draft id. */
export const appStateHash = (app, id = "\\w+") =>
  (appStateKeep() ? `#\\/app\\/${app}\\/${id}` : `#\\/z2ui5-xapp-state=${id}`);

/** One JSON-RPC message to the agent endpoint (cds.requires.cap2ui5.agent).
 *  `body` is the message or a batch; `user` a mocked user, none for anonymous.
 *  Answers the HTTP status, the parsed body and - for a tools/call - the
 *  tool's result as `tool`: { error, text, json } (json when the text is). */
export async function mcp(url, body, { user, headers = {} } = {}) {
  const h = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers };
  if (user) h.Authorization = "Basic " + Buffer.from(`${user}:`).toString("base64");
  const r = await fetch(url, { method: "POST", headers: h, body: typeof body === "string" ? body : JSON.stringify(body) });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 202, or an error page */ }
  let tool = null;
  const result = json?.result;
  if (result?.content) {
    const t = result.content[0]?.text ?? "";
    let parsed = null;
    try { parsed = JSON.parse(t); } catch { /* a refusal is a sentence */ }
    tool = { error: result.isError === true, text: t, json: parsed };
  }
  return { status: r.status, headers: r.headers, text, json, tool };
}

/** A tools/call message. */
export const toolCall = (name, args = {}, id = 1) =>
  ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
