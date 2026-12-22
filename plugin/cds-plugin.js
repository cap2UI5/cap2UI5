// @cap2ui5/cds-plugin - cap2UI5, the CAP plugin.
//
// CAP loads this file from every dependency that has one, so
// `npm i @cap2ui5/cds-plugin` is the whole installation: on the next cds serve
// the roundtrip route exists, the UI5 shell is served, and cds deploy creates
// cap2ui5.Drafts next to the project's own entities (index.cds, contributed
// through package.json#cds). The project's own server.js, if it has one, is
// untouched.
//
// The runtime underneath is upstream's own - the real ABAP, downported and
// transpiled by @abaplint/transpiler, published as @abap2ui5/node-runtime. There is
// no port, no transpiler of our own, no hand-maintained framework class.
const cds = require("@sap/cds");
const express = require("express");
const { locate, boot, loadApps } = require("./lib/runtime");
const { definedApps, configure, MAIN_TIMEOUT } = require("./lib/define-app");
const { startupHints } = require("./lib/hints");
const { config } = require("./lib/config");
const { Answer } = require("./lib/answer");
const { givesTurn, inFramework } = require("./lib/turn");
const { overBudget } = require("./lib/budget");

// One logger, as every CAP module and plugin has: plain `[cap2ui5] - ...` lines
// in development, and in production the JSON records CAP writes for itself,
// with the request's correlation_id - so the plugin's lines land in the same
// log search as everything else instead of as loose text on stdout.
const LOG = cds.log("cap2ui5");
// When the queue of roundtrips says it is slow: a roundtrip that came in
// behind others and took this long, and no more often than that - slow( ).
const QUEUE_WARN_MS = 1000;
const QUEUE_WARN_EVERY_MS = 10000;

/** thrown inside the transaction of a roundtrip whose answer says it failed */
const ROLLBACK = Symbol("cap2ui5.rollback");

// A request-derived reference (the correlation id) made fit for an error
// body: letters, digits and . _ : - only, at most 128 of them, "-" when
// nothing is left.
const safeRef = (id) => String(id ?? "").replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 128) || "-";

// `cds add cap2ui5`: the first app. cds.add exists only while cds add runs,
// and the optional call leaves the require( ) unevaluated otherwise.
cds.add?.register?.("cap2ui5", require("./lib/add").facet());

/** @cap2ui5/agent, as the project installed it - or a start that fails,
 *  saying which package the setting needs. */
function agentPackage() {
  let where;
  try {
    where = require.resolve("@cap2ui5/agent", { paths: [cds.root, __dirname] });
  } catch (e) {
    if (e?.code !== "MODULE_NOT_FOUND") throw e;
    throw new Error("[cap2ui5] cds.requires.cap2ui5.agent switches the agent endpoint on, and the endpoint is " +
      "the package @cap2ui5/agent, which this project does not have - add it (npm add @cap2ui5/agent), or " +
      "leave the setting out");
  }
  return require(where);
}

cds.on("bootstrap", (app) => {
  const conf = config();                      // cds.requires.cap2ui5 - see lib/config.js
  if (!conf) return LOG.debug("switched off: cds.requires.cap2ui5 is false");
  configure({ timeout: conf.timeout });       // how long an async main( ) may take
  const rt = locate();
  LOG.info(`@abap2ui5/node-runtime ${rt.version} from ${rt.dir}`);

  // The runtime and the draft store boot NOW, alongside CAP loading the model.
  // The apps load once CAP has served it, as CAP loads a service
  // implementation, so an app module may use cds.entities( ) while it loads.
  //
  // CAP awaits 'served' handlers - and only those - before it listens. So the
  // server listens once every app can answer, and a runtime or an app module
  // that fails to load fails the start, as a service implementation that
  // throws does.
  let served;
  let origins = new Map();                    // app -> "the project" or its package
  const afterLoad = [];                       // checks of the loaded apps - the agent's, where it is on
  const ready = Promise.all([boot(conf), new Promise((resolve) => (served = resolve))])
    .then(async ([host]) => {
      origins = await loadApps(conf);
      for (const check of afterLoad) check();
      listApps();
      return host;
    });
  ready.catch(() => {});                 // it fails the start below; nothing else awaits it yet
  cds.once("served", () => { served(); return ready; });

  // CAP's start page - served in development - lists the HTML files in app/
  // under "Web Applications", plus cds.app._app_links. The apps belong in
  // that list: without it, a fresh project's start page shows CAP's services
  // and nothing to say that the route exists. _app_links is not documented;
  // coexistence.test.mjs fails if CAP stops reading it, and all that is lost
  // then is the list.
  function listApps() {
    if (!cds.env.server?.index) return;
    const route = conf.routes[0].replace(/^\//, "");
    const links = (app._app_links ??= []);
    for (const name of definedApps()) links.push(`${route}?app_start=${encodeURIComponent(name)}`);
  }

  // Where to click, once there is something to click. Not in production -
  // there the addresses and a login hint are noise, and the login hint would
  // name a development user.
  cds.once("listening", ({ url }) => {
    ready.then(() => {
      const lines = startupHints({
        apps: definedApps(),
        origins,
        startPage: Boolean(cds.env.server?.index),
        url,
        route: conf.routes[0],
        appsDir: conf.apps,
        auth: cds.env.requires?.auth,
        roles: conf.roles,
        agent: agent?.path,
        production: cds.env.profiles?.includes("production"),
      });
      for (const line of lines) LOG.info(line);
    }, () => {});
  });

  // No static frontend route: the page the roundtrip route answers a GET
  // with loads the UI5 component as bundles from this same route
  // (?z2ui5-bundle, carried in the transpiled framework, from the runtime's
  // own commit) - so the browser needs no files from here.

  // gzip: the runtime package's compress( ), one per process. The package is
  // an ES module and this file is not, so the middleware is there after an
  // import - which the first request waits for, and no later one notices.
  const compressing = import("@abap2ui5/node-runtime/compress").then((m) => m.compress());
  const compress = (req, res, next) => compressing.then((mw) => mw(req, res, next), next);

  // Who may call, decided the way CAP decides it for a service annotated with
  // @requires (check_roles in CAP's HTTP adapter): any one of the roles lets
  // the user in; an anonymous user is asked to log in (401); an authenticated
  // user without the role is refused (403). The auth strategy of
  // cds.requires.auth has run by then, in the chain below. "any" is CAP's
  // pseudo role for everybody, anonymous included, and no roles let anybody
  // in as well. The guard only decides: CAP's own error middleware, last on
  // the route, answers - so the login challenge, the status and the error
  // body are the ones CAP sends for its own services.
  const { roles } = conf;
  const guard = (req, res, next) => {
    const user = cds.context?.user;
    if (!roles.length || roles.some((role) => user?.is(role))) return next();
    if (!user?.is("authenticated-user")) return next(401);
    next(new cds.error(403, `User '${user.id}' is lacking required roles: [${roles}]`));
  };

  // What a CAP protocol adapter does with an error before the final handler
  // sees it: a status, the code CAP derives from it, the message - and nothing
  // of the body parser's internals. Measured on a CAP service: a body over the
  // limit answers {"error":{"message":"request entity too large","code":"413"}};
  // passed on raw, the same 413 also carried expected, length, limit and type.
  const normalize = (err, req, res, next) => {
    if (typeof err === "number") return next(err);                 // 401: the login challenge
    const status = err.status ?? err.statusCode ?? 500;
    next(Object.assign(new cds.error(status, err.message), { code: String(status) }));
  };

  const telemetry = require("./lib/metrics");
  const admit = require("./lib/capacity").capacity(cds.env.requires?.db?.pool?.max, conf.queueTimeout);
  let inFlight = 0;                              // roundtrips queued or running
  let warnedAt = -Infinity;                      // when the queue last said it was slow

  // The roundtrip endpoint. cl_express_icf_shim is upstream's own adapter and
  // reads plain express fields (req.method, req.body, headers, url) - so CAP,
  // whose handlers expose the raw express request, can hand it the same objects
  // an express app would. That is the whole reason this plugin is short.
  //
  // cds.middlewares.before is NOT optional. cds.context - and with it
  // cds.context.user - exists only where CAP's own middlewares ran, and CAP
  // mounts them per service path, never globally. A route mounted straight on
  // express does not get them: the draft store then sees every caller as
  // "anonymous", a draft created by alice answers to bob, and the owner
  // binding z2ui5_if_ui5_draft_store promises is void (auth.test.mjs).
  //
  // guard BEFORE the body parser: it reads cds.context and nothing else, and
  // behind the parser an unauthenticated caller could make the server buffer
  // a whole body - up to the limit - before the 401 was even decided.
  //
  // compression behind the guard: gzip for what the handler answers - the
  // compression upstream asks the ICF for, which the express shim does not
  // have. It is the runtime package's own compress( ) (its README,
  // "Compression"), unless cds.requires.cap2ui5.compression is false.
  //
  // cds.middlewares.errors( ) LAST, as CAP mounts it behind every protocol
  // adapter, with normalize in front of it as the adapter's own error step: it
  // answers what the guard and the body parser pass on (401, 403, 413) in
  // CAP's format. The roundtrip handler answers its own failures.
  app.all(
    conf.routes,
    ...cds.middlewares.before.filter(Boolean),
    guard,
    ...(conf.compression ? [compress] : []),
    // type: every request that has a body, whatever its Content-Type says,
    // the header missing included ("*/*" does not match that) - an ICF
    // handler reads the body it is given.
    express.raw({ type: () => true, limit: conf.limit }),
    roundtrip,
    normalize,
    cds.middlewares.errors(),
  );

  // The agent endpoint - @cap2ui5/agent, only where a project switches it on
  // (cds.requires.cap2ui5.agent). It is mounted the way the roundtrip route
  // is, with the same guard, and runs `roundtrip` below in process - the
  // agent acts as the user who called and never as anybody else. A setting
  // without the package fails the start: a switch that silently does nothing
  // is worse than none.
  const agent = conf.agent && agentPackage().mount({
    app, setting: conf.agent, routes: conf.routes, limit: conf.limit, ready, roundtrip, guard, normalize,
  });
  if (agent) afterLoad.push(agent.checkApps);

  // One roundtrip: upstream's express adapter with the framework's ICF handler,
  // in ONE transaction of the project's database - the draft and whatever the
  // app wrote commit together, or not at all. The answer is held until then
  // (lib/answer.js): a roundtrip that failed - an app that threw, a main( )
  // given up after the timeout, a 4xx/5xx of the framework - rolls back, and
  // one that commits is what the browser is told about.
  //
  // In the framework one at a time per process: the transpiled framework
  // keeps per-request state where ABAP keeps it per work process, so the
  // roundtrip runs in the runtime package's exclusive( ), in the stateful
  // session of the CAP user who calls (withSession( ), bound to tenant and
  // id) - see srv/hostcore.mjs there. Where the runtime has outside( )
  // (lib/turn.js), a roundtrip gives that turn away while it waits for the
  // database or for an async main( ), and the next one runs meanwhile.
  // A roundtrip that took a second or more and came in behind others says so,
  // at most every ten seconds.
  async function roundtrip(req, res) {
    const arrived = Date.now();
    if (conf.maxInFlight && inFlight >= conf.maxInFlight) {
      telemetry.rejected.add(1);
      return res.status(503).set("Retry-After", "1").type("text/plain").send("cap2ui5 busy");
    }
    const ahead = inFlight++;
    const user = cds.context?.user;
    const owner = user?.id ? `${cds.context?.tenant ?? ""}\u0000${user.id}` : "";
    const answer = new Answer();
    // values, not only bytes (lib/budget.js) - here, so that the agent's
    // roundtrips, which run this handler in process, are counted too
    const over = overBudget(req.body, conf.maxValues);
    if (over) {
      inFlight--;
      return res.status(413).type("text/plain").set("X-Content-Type-Options", "nosniff").send(over);
    }
    try {
      await telemetry.timed(admit, () => cds.tx(async () => {
        const host = await ready;
        await inFramework(() => {
          if (!req.body || !Buffer.isBuffer(req.body)) req.body = Buffer.alloc(0);
          return host.withSession(req, answer, () => host.shim.run({ req, res: answer, class: "ZCL_SICF" }), { owner });
        });
        if (answer.failed) throw ROLLBACK;
      }));
    } catch (e) {
      if (e instanceof require("./lib/capacity").QueueTimeout) {
        telemetry.rejected.add(1);
        return res.status(503).set("Retry-After", "1").type("text/plain").send("cap2ui5 busy");
      }
      if (e !== ROLLBACK) return fail(e, res);
    } finally {
      inFlight--;
      if (ahead) slow(Date.now() - arrived, ahead);
    }
    answer.writeTo(res);
  }

  /** A roundtrip that came in behind others and took a second or more: they
   *  take turns - in the framework, or for SQLite's one connection. */
  function slow(ms, ahead) {
    if (ms < QUEUE_WARN_MS || Date.now() - warnedAt < QUEUE_WARN_EVERY_MS) return;
    warnedAt = Date.now();
    const why = !givesTurn() ? "roundtrips run one at a time per process, so a slow main( ) holds everyone"
      : cds.env.requires?.db?.kind === "sqlite" ? "a roundtrip is a transaction, and on SQLite's one connection they take turns"
        : "the database or the framework kept it waiting";
    LOG.warn(`a roundtrip took ${ms} ms behind ${ahead} other(s): ${why} - look for the app that awaits, or run more instances`);
  }

  /** A roundtrip that threw: rolled back, and answered with a reference.
   *  The detail goes to the log, not to the caller - CDS and driver messages
   *  carry entity names, SQL fragments and deployment paths. The reference is
   *  the correlation id, which CAP may take from a request header, so it is
   *  stripped to what an id is made of before it reaches the body. */
  function fail(e, res) {
    const ref = safeRef(cds.context?.id);
    const late = e?.code === MAIN_TIMEOUT;      // lib/app/timeout.js: 504, given up rather than broken
    LOG.error(`roundtrip ${late ? "timed out" : "failed"} (${ref}):`, e);
    if (res.headersSent) return;
    res.status(late ? 504 : 500).type("text/plain").set("X-Content-Type-Options", "nosniff")
      .send(`roundtrip ${late ? "timed out" : "failed"} (${ref})`);
  }
});
