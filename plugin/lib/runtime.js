// Locating and booting @abap2ui5/node-runtime - the part of the plugin that knows
// the runtime is a package and not a directory.
const cds = require("@sap/cds");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { installExit } = require("./define-exit");
const { definedApps } = require("./define-app");
const { bindAbi, registerClass, classOf, classInfo } = require("./abi");

const LOG = cds.log("cap2ui5");

/** Where the runtime package is: resolved like any dependency of the plugin,
 *  so what loads is the version plugin/package.json pins - the one the ABI
 *  gate (abi-gate.test.mjs) was run against - never one the project happens
 *  to have beside it. A project that wants another runtime says so the way
 *  npm provides for a dependency of a dependency - `overrides` - and the log
 *  line below names what was loaded. */
function locate() {
  const pkg = require.resolve("@abap2ui5/node-runtime/package.json");
  return { dir: path.dirname(pkg), version: require(pkg).version };
}

/** The version of the runtime's host exports this plugin is written against
 *  (HOST_API in @abap2ui5/node-runtime, srv/hostcore.mjs). */
const HOST_API = 1;
/** The exports the plugin uses that were added to HOST_API 1 after it was
 *  first numbered - hostContract( ) asks for these by name. */
const ADDED = ["setExit", "draftExpiryHours", "draftChainWindow", "draftNotFound", "classOf", "classNames", "classInfo", "box.dataRef"];

/**
 * The runtime's host contract, asked once and by its number. The runtime
 * versions what a host may use - initialize( ) and its options, run( ),
 * exclusive( ), outside( ), withSession( ), the interop functions - and
 * raises HOST_API when one of them changes incompatibly. So the plugin asks
 * for that number instead of for each function it is about to call, and has
 * no second code path for a runtime that lacks one: a runtime that speaks
 * another version is refused here, before anything is booted, by a message
 * that names both sides.
 */
function hostContract(host, version = locate().version) {
  if (host?.HOST_API === HOST_API) {
    // An export that was ADDED does not raise HOST_API - a host asks for
    // those by name, the contract says. These are the ones added after the
    // first HOST_API 1; a runtime without them is refused like one that
    // speaks another version, not worked around.
    const missing = ADDED.filter((name) => typeof (name.startsWith("box.") ? host.box?.[name.slice(4)] : host[name]) !== "function");
    if (!missing.length) return host;
    throw new Error(`[cap2ui5] @abap2ui5/node-runtime ${version} has HOST_API ${HOST_API}, but not its exports ` +
      `${missing.join(", ")} - it is older than the runtime this @cap2ui5/cds-plugin is written against. The plugin ` +
      "pins the runtime it runs on - an `overrides` entry or a lockfile that puts another one under it is what to look for.");
  }
  const theirs = host?.HOST_API === undefined ? "has no HOST_API (it predates the host contract)" : `has HOST_API ${host.HOST_API}`;
  throw new Error(`[cap2ui5] @abap2ui5/node-runtime ${version} ${theirs}; this @cap2ui5/cds-plugin is written against ` +
    `HOST_API ${HOST_API}. The plugin pins the runtime it runs on - an \`overrides\` entry or a lockfile that ` +
    "puts another one under it is what to look for.");
}

/**
 * Boot the ABAP runtime once, with the CDS draft store in it. Resolves to the
 * runtime package's entry point: its exclusive( ), withSession( ) and run( )
 * are what the route puts around and into every roundtrip.
 *
 * The boot and the roundtrip use documented exports of the runtime only
 * (hostContract above) - no import of its transpiled modules, and no
 * framework class addressed by name for what the runtime exports: the user
 * exit is setExit( ), the draft rules are draftExpiryHours( ),
 * draftChainWindow( ) and draftNotFound( ), a class is classOf( ). The boot
 * is the package's own
 * initialize( ): the database, the framework, the user-exit seam - and, by
 * its options, the three things a host with a database of its own decides:
 *   - `draftStore`: drafts go into the CAP database, not the runtime's
 *     private SQLite. The framework's session state is an ordinary CDS
 *     entity, sharing the project's connection, transactions and
 *     authorization with every other service. Given to initialize( ), so it
 *     is there before the first roundtrip.
 *   - `serializer: "xml"`: a draft row carries the app's state, the
 *     framework's own asXML - not the id of a container kept in this
 *     process, which names nothing after a restart or in a second instance.
 *   - `draftSweepMs: 0`: the runtime's sweep timer stays off. It would run
 *     the store's cleanup( ) outside any request, so outside cds.context and
 *     its tenant; the framework's own cleanup on an app start and
 *     purgeDrafts( ) (lib/draft-store.js) are the two that run here.
 */
async function boot() {
  const host = hostContract(await import("@abap2ui5/node-runtime"));
  bindAbi(host);                                 // what lib/abi.js and lib/turn.js call from here on

  // Importing the entry point loaded the framework's classes, so the store
  // can be registered - and built - before initialize( ) takes it.
  const { ZCL_CDS_DRAFT_STORE } = require("./draft-store");
  registerClass(ZCL_CDS_DRAFT_STORE, { name: "ZCL_CDS_DRAFT_STORE", interfaces: ["Z2UI5_IF_UI5_DRAFT_STORE"], replace: true });
  await host.initialize({
    draftStore: await new ZCL_CDS_DRAFT_STORE().constructor_(),
    serializer: "xml",
    draftSweepMs: 0,
  });
  LOG.info(`drafts live in cap2ui5.Drafts (runtime host API ${host.HOST_API})`);
  return host;
}

/**
 * The packages that bring apps: every direct dependency of the project whose
 * package.json says where its app modules are -
 *
 *   "cap2ui5": { "apps": "srv/apps" }
 *
 * - found the way CAP finds its plugins (lib/plugins.js in @sap/cds): the
 * project's dependencies and, outside production, its devDependencies, so a
 * package added with `npm add -D` brings its apps to development only. A
 * dependency that is not installed, or says nothing, brings none; one whose
 * apps directory lies outside the package, or is missing, is skipped with a
 * warning, as that is a packaging mistake its author wants to hear about.
 *
 * Looked up in node_modules as Node looks up a package, not with
 * require.resolve( ): a package's `exports` need not list package.json.
 *
 * @param {string}  [root] the project, cds.root
 * @param {boolean} [dev]  whether devDependencies count, as for CAP's plugins
 * @returns {{ name: string, dir: string }[]} in the order package.json lists them
 */
function appPackages(root = cds.root, dev = process.env.NODE_ENV !== "production") {
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")); } catch { return []; }
  const deps = { ...pkg.dependencies, ...(dev && pkg.devDependencies) };
  const found = [];
  for (const name of Object.keys(deps)) {
    const home = installed(name, root);
    if (!home) continue;
    let declared;
    try { declared = JSON.parse(fs.readFileSync(path.join(home, "package.json"), "utf8")).cap2ui5?.apps; } catch { continue; }
    if (declared === undefined) continue;
    const dir = typeof declared === "string" ? path.resolve(home, declared) : null;
    const inside = dir && !path.relative(home, dir).startsWith("..") && !path.isAbsolute(path.relative(home, dir));
    if (!inside) {
      LOG.warn(`${name}: cap2ui5.apps in its package.json has to be a directory inside the package - its apps are not loaded`);
    } else if (!fs.existsSync(dir)) {
      LOG.warn(`${name}: its apps directory ${declared} is not in the installed package - is it in package.json#files?`);
    } else {
      found.push({ name, dir });
    }
  }
  return found;
}

/** The directory of an installed package, or null: the first
 *  node_modules/<name> from root upwards, as Node finds it. */
function installed(name, root) {
  for (let dir = path.resolve(root); ; dir = path.dirname(dir)) {
    const home = path.join(dir, "node_modules", name);
    if (fs.existsSync(path.join(home, "package.json"))) return fs.realpathSync(home);
    if (path.dirname(dir) === dir) return null;
  }
}

/** Import every .js/.mjs/.cjs file in dir, in name order. */
async function importAll(dir) {
  const files = fs.readdirSync(dir).filter((f) => /\.(c|m)?js$/.test(f)).sort();
  for (const f of files) await import(pathToFileURL(path.join(dir, f)).href);
  return files.length;
}

/**
 * Load the apps: the project's own - every .js/.mjs/.cjs file in the apps
 * directory is an app module - and then those of the packages it depends on
 * (appPackages above). A project without any simply has no JavaScript apps -
 * the ABAP ones still run. Then bind the user exit one of them may register.
 *
 * An app is registered by its name, and a later defineApp( ) of the same name
 * replaces it. So the project's own apps load first, and a package does not
 * get to replace an app that is already there: the project's stays, or the
 * one of the package listed first, with a warning naming both.
 *
 * Only once boot( ) has finished, because defineApp boxes an app's fields with
 * abap.types.* - the global the runtime installs. And only once CAP has served
 * the model, as CAP loads a service implementation: an app module may reach
 * for cds.entities( ) while it loads.
 *
 * @returns {Map<string, string>} app name -> "the project" or the package it came from
 */
async function loadApps(conf) {
  const own = path.resolve(cds.root, conf.apps);
  const origin = new Map();                       // app name -> where it was loaded from
  const record = (from) => { for (const n of definedApps()) if (!origin.has(n)) origin.set(n, from); };

  if (fs.existsSync(own)) {
    const n = await importAll(own);
    LOG.info(`${n} app module(s) loaded from ${path.relative(cds.root, own) || "."}`);
  }
  record("the project");

  for (const { name, dir } of appPackages()) {
    const before = new Map([...origin.keys()].map((n) => [n, classOf(n)]));
    const n = await importAll(dir);
    for (const [app, cls] of before) {
      if (classOf(app) === cls) continue;
      const { interfaces, attributes } = classInfo(cls);
      registerClass(cls, { name: app, interfaces, attributes, replace: true });
      LOG.warn(`${name} defines ${app}, which ${origin.get(app)} defines already - that one stays`);
    }
    record(name);
    LOG.info(`${n} app module(s) loaded from ${name}`);
  }

  // The user exit AFTER the app modules: a project registers it with
  // defineExit( ) from a file in the apps directory, so there is nothing to
  // bind until they have run. See lib/define-exit.js for why the host binds it
  // instead of the framework discovering it.
  if (await installExit()) LOG.info("user exit installed");
  return origin;
}

module.exports = { locate, boot, loadApps, appPackages, hostContract, HOST_API };
