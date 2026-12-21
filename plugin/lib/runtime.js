// Locating and booting @abap2ui5/node-runtime - the part of the plugin that knows
// the runtime is a package and not a directory.
const cds = require("@sap/cds");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const { installExit } = require("./define-exit");
const { definedApps } = require("./define-app");
const { bindTurn } = require("./turn");
const { bindAbi, registerClass, objectRef, classInfo } = require("./abi");

const { contractV1, frameworkV1 } = require("./host-contract");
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

/**
 * Boot the ABAP runtime once and install the CDS draft store. Resolves to
 * the runtime package's entry point (srv/host.mjs): its exclusive( ) and
 * withSession( ) are what the route puts around every roundtrip, and
 * `shim` - upstream's express adapter - is what it calls inside them.
 *
 * The boot is the package's own initialize( ): the database, the framework,
 * and the user-exit seam (z2ui5_cl_ui5_user_exit=>set_instance( ), so the
 * framework stops asking a class repository this runtime does not have).
 * Two things initialize( ) sets up for a process that keeps its drafts in
 * memory are put back, because here they live in the CAP database:
 *   - its draft sweep timer stays off (draftSweepMs: 0). It would run the
 *     store's cleanup( ) outside any request, so outside cds.context and its
 *     tenant; the framework's own cleanup on an app start and purgeDrafts( )
 *     (lib/draft-store.js) are the two that run here.
 *   - the live-container serializer is replaced by the shipped asXML one
 *     (an unbound set_serializer( ), as the package's README says for a
 *     store that outlives the process): a draft row has to carry the app's
 *     state, or a restart and a second instance would find an id that names
 *     nothing.
 *
 * The store must be installed before the first roundtrip, or the first draft
 * lands in the runtime's private SQLite.
 */
async function boot({ requireOverlap = false } = {}) {
  const host = await import("@abap2ui5/node-runtime");
  const { framework } = await import("@abap2ui5/node-runtime/srv/framework.mjs");
  const capabilities = contractV1(host, requireOverlap);
  await host.initialize({ draftSweepMs: 0 });

  // Drafts go into the CAP database, not the ABAP runtime's private SQLite:
  // one set_instance( ) and the framework's session state is an ordinary CDS
  // entity, sharing the project's connection, transactions and authorization
  // with every other service.
  bindAbi(host);                                 // the runtime's registerClass( ) where it has one - lib/abi.js
  const { ZCL_CDS_DRAFT_STORE } = require("./draft-store");
  registerClass(ZCL_CDS_DRAFT_STORE, { name: "ZCL_CDS_DRAFT_STORE", interfaces: ["Z2UI5_IF_UI5_DRAFT_STORE"], replace: true });
  const fw = frameworkV1(framework());
  await fw.z2ui5_cl_ui5_srv_draft.set_instance({
    store: objectRef(await new ZCL_CDS_DRAFT_STORE().constructor_(), "Z2UI5_IF_UI5_DRAFT_STORE"),
  });
  await fw.z2ui5_cl_ui5_app_cont.set_serializer({
    serializer: new abap.types.ABAPObject({ qualifiedName: "Z2UI5_IF_UI5_SERIALIZER" }),
  });
  LOG.info("drafts live in cap2ui5.Drafts");

  // outside( ): a roundtrip that waits for its queries gives the turn away
  if (bindTurn(host)) LOG.info("roundtrips give the framework to the next one while they wait for the database");
  return { capabilities, exclusive: host.exclusive, withSession: host.withSession, shim: fw.cl_express_icf_shim };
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
    const before = new Map([...origin.keys()].map((n) => [n, abap.Classes[n]]));
    const n = await importAll(dir);
    for (const [app, cls] of before) {
      if (abap.Classes[app] === cls) continue;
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

module.exports = { locate, boot, loadApps, appPackages };
