#!/usr/bin/env node
/**
 * consumer-test — install the packages the way a user would, and use them.
 *
 * WHY THIS EXISTS
 * ---------------
 * Everything else in this repository runs inside the npm WORKSPACE, where
 * `@cap2ui5/cds-plugin` and `@abap2ui5/node-runtime` are symlinks to plugin/
 * and runtime/.
 * That proves the code works; it proves nothing about the PACKAGE. A missing
 * entry in `files`, a `main` that points at nothing, a cds-plugin.js that CAP
 * only finds because the workspace put it somewhere convenient, a model
 * contribution that depends on a relative path - none of those can fail in
 * the workspace, and all of them fail on `npm i @cap2ui5/cds-plugin`.
 *
 * So this packs the packages exactly as `npm publish` would, installs the
 * tarballs into a throwaway CAP project that has never heard of this
 * repository, and drives a roundtrip through them:
 *
 *   - the plugin is loaded because it IS a cds-plugin, from node_modules
 *   - `require("@cap2ui5/cds-plugin")` resolves and exports what the docs say
 *   - index.cds reaches the project's model, so cds deploy makes the table
 *   - the runtime that loads is the version the plugin pins
 *   - the route answers: bootstrap page, UI5 shell, start, event, and 401
 *     for a caller with no credentials
 *   - the agent endpoint, switched on as a project switches it on, operates
 *     an app over MCP - with the vendored snapshot code from the package
 *   - the plugin alone installs no ABAP parser and no `cap2ui5` command;
 *     once the project adds @cap2ui5/abap2js, `npx --no-install cap2ui5
 *     abap2js`, as the README gives it, translates an ABAP app (the
 *     client's ABAP types read from the downport/ of the runtime the plugin
 *     pins) and the translated app starts
 *
 * Not part of `npm test`: it installs from the network and takes about a
 * minute. Run it before publishing, and after anything that touches `files`,
 * `main`, `exports`, index.cds or how the runtime is located.
 *
 * Usage:  node scripts/consumer-test.mjs [--keep]
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEEP = process.argv.includes("--keep");
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

/** A probe run INSIDE the consumer project. Its whole point is to fail when
 *  the package is broken, so a non-zero exit is a finding to report, not a
 *  crash to propagate: `npm i` of a package whose `files` forgot lib/ throws
 *  MODULE_NOT_FOUND here, and a raw stack trace is a worse answer than the
 *  name of the check that noticed. */
const probe = (src, cwd) => {
  try {
    return { ok: true, out: run(process.execPath, ["-e", src], cwd).trim() };
  } catch (e) {
    const err = String(e.stderr || e.message).trim().split("\n");
    return { ok: false, out: "", why: err.find((l) => /Error|Cannot/.test(l)) ?? err[0] ?? "failed" };
  }
};

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "  ok  " : "  FAIL"}  ${name}${detail ? `  ${detail}` : ""}`);
  if (!ok) failures++;
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cap2ui5-consumer-"));
const proj = path.join(dir, "proj");
try {
  console.log(`consumer-test: ${dir}`);

  const published = process.argv.includes("--published");
  const latest = name => "@cap2ui5/"+name+"@latest";
  // --- pack, exactly as publish would ---------------------------------------
  if (!published) for (const pkg of ["plugin", "runtime", "abap2js", "agent", "samples"]) {
    run("npm", ["pack", "--pack-destination", dir], path.join(ROOT, pkg));
  }
  const tarballs = fs.readdirSync(dir).filter((f) => f.endsWith(".tgz"));
  if (!published) check("the five packages pack", tarballs.length === 5, tarballs.join(" "));
  const translator = tarballs.find((t) => t.startsWith("cap2ui5-abap2js-"));
  // the samples are a development dependency, added with the translator below
  const samples = tarballs.find((t) => t.startsWith("cap2ui5-samples-"));

  // --- a CAP project that has never heard of this repository ----------------
  // on the CAP versions the test project is on - which is what a CI leg that tests
  // another cds major changes, so the package is checked on that major too
  const example = JSON.parse(fs.readFileSync(path.join(ROOT, "test", "project", "package.json"), "utf8"));
  fs.mkdirSync(path.join(proj, "srv", "apps"), { recursive: true });
  fs.writeFileSync(path.join(proj, "package.json"), JSON.stringify({
    name: "cap2ui5-consumer-probe",
    private: true,
    dependencies: {
      "@cap-js/sqlite": example.dependencies["@cap-js/sqlite"],
      "@sap/cds": example.dependencies["@sap/cds"],
    },
    cds: { requires: { db: { kind: "sqlite", credentials: { url: "db.sqlite" },
                            client: { timeout: 5000 } },
                       cap2ui5: { agent: { apps: ["ZCL_PROBE"] } } } },
  }, null, 2));
  fs.writeFileSync(path.join(proj, "srv", "apps", "probe.js"), `
const { defineApp } = require("@cap2ui5/cds-plugin");
defineApp("ZCL_PROBE", class {
  name = "";
  main(client) {
    if (client.check_on_navigated()) {
      client.view_display(\`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m" displayBlock="true" height="100%">
        <Shell><Page title="Probe"><Input value="\${client._bind("name")}"/>
        <Button text="Go" press="\${client._event("GO")}"/></Page></Shell></mvc:View>\`);
      return;
    }
    if (client.check_on_event("GO")) client.message_box_display(\`Hello, \${this.name}!\`);
  }
});
`);

  // an ABAP app for `cap2ui5 abap2js` to translate into srv/apps
  fs.mkdirSync(path.join(proj, "abap"));
  fs.writeFileSync(path.join(proj, "abap", "zcl_probe_abap.clas.abap"), `CLASS zcl_probe_abap DEFINITION PUBLIC.
  PUBLIC SECTION.
    INTERFACES z2ui5_if_app.
    DATA name TYPE string VALUE \`ABAP\`.
  PROTECTED SECTION.
  PRIVATE SECTION.
ENDCLASS.
CLASS zcl_probe_abap IMPLEMENTATION.
  METHOD z2ui5_if_app~main.
    IF client->check_on_navigated( ).
      DATA(view) = z2ui5_cl_ui5_view_builder=>factory(
          )->ele( n = \`View\` ns = \`mvc\`
              )->a( n = \`xmlns\`     v = \`sap.m\`
              )->a( n = \`xmlns:mvc\` v = \`sap.ui.core.mvc\` ).
      view->tag( \`Input\`
          )->a( n = \`value\` v = client->_bind( name ) ).
      client->view_display( view->stringify( ) ).
    ENDIF.
  ENDMETHOD.
ENDCLASS.
`);

  run("npm", ["install", "--no-audit", "--no-fund",
    ...published ? [latest("cds-plugin"),latest("agent")] : tarballs.filter((t) => t !== translator && t !== samples).map((t) => path.join(dir, t))], proj);
  check("npm install of the plugin, the runtime and the agent endpoint succeeds", true);

  // --- the translator is a package of its own -------------------------------
  // a project that only serves apps gets neither the parser nor the command;
  // it adds @cap2ui5/abap2js, as the README says
  check("the plugin installs no @abaplint/core",
    !fs.existsSync(path.join(proj, "node_modules", "@abaplint", "core")));
  check("the plugin installs no cap2ui5 command",
    !fs.existsSync(path.join(proj, "node_modules", ".bin", "cap2ui5")));
  run("npm", ["install", "--no-audit", "--no-fund", "--save-dev", ...published ? [latest("abap2js"),latest("samples")] : [path.join(dir, translator), path.join(dir, samples)]], proj);

  let translated;
  try {
    translated = { ok: true, out: run("npx", ["--no-install", "cap2ui5", "abap2js", "abap", "--out", "srv/apps"], proj) };
  } catch (e) {
    translated = { ok: false, out: String(e.stderr || e.message).trim().split("\n")[0] };
  }
  check("npx --no-install cap2ui5 abap2js translates an ABAP app into srv/apps",
    translated.ok && fs.existsSync(path.join(proj, "srv", "apps", "zcl_probe_abap.js")), translated.out.trim());

  // --- what a consumer's code sees -----------------------------------------
  const surface = probe(`console.log(JSON.stringify(Object.keys(require("@cap2ui5/cds-plugin"))))`, proj);
  const exported = surface.ok ? JSON.parse(surface.out) : [];
  check("require(\"@cap2ui5/cds-plugin\") exports the documented surface",
    ["defineApp", "defineExit", "t", "z2ui5_cl_ui5_view_builder", "z2ui5_if_client", "ViewBuilder", "purgeDrafts"]
      .every((k) => exported.includes(k)),
    surface.ok ? exported.join(", ") : surface.why);

  const pkgDir = path.join(proj, "node_modules", "@cap2ui5", "cds-plugin");
  for (const f of ["README.md", "CHANGELOG.md", "LICENSE", "cds-plugin.js", "index.cds", "index.js", "index.d.ts", "lib"]) {
    check(`the package contains ${f}`, fs.existsSync(path.join(pkgDir, f)));
  }
  const abap2jsDir = path.join(proj, "node_modules", "@cap2ui5", "abap2js");
  for (const f of ["README.md", "CHANGELOG.md", "LICENSE", "index.js", "index.d.ts", "lib", "bin"]) {
    check(`@cap2ui5/abap2js contains ${f}`, fs.existsSync(path.join(abap2jsDir, f)));
  }
  const agentDir = path.join(proj, "node_modules", "@cap2ui5", "agent");
  for (const f of ["README.md", "CHANGELOG.md", "LICENSE", "cds-plugin.js", "index.cds", "index.js", "index.d.ts",
    "lib/vendor/appclient.mjs"]) {
    check(`@cap2ui5/agent contains ${f}`, fs.existsSync(path.join(agentDir, f)));
  }
  const types = JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf8")).types;
  check("its package.json names the type declarations it ships",
    !!types && fs.existsSync(path.join(pkgDir, types)), String(types));

  // --- the model contribution, and the table it makes ----------------------
  const model = probe(`
    const cds = require("@sap/cds");
    cds.load("*").then((m) => console.log(JSON.stringify(
      Object.keys(cds.linked(m).definitions).filter((n) => n.startsWith("cap2ui5")))));
  `, proj);
  const defs = model.ok ? JSON.parse(model.out) : [];
  check("index.cds reaches the project's model", defs.includes("cap2ui5.Drafts") && defs.includes("cap2ui5.AgentLog"),
    model.ok ? defs.join(", ") : model.why);

  const deploy = probe(`
    const cds = require("@sap/cds");
    (async () => {
      const m = await cds.load("*");
      await cds.deploy(m).to(await cds.connect.to("db"));
    })().catch((e) => { console.error(e); process.exit(1); });
  `, proj);
  check("cds deploy creates the drafts table",
    deploy.ok && fs.existsSync(path.join(proj, "db.sqlite")), deploy.ok ? "" : deploy.why);

  // the scheduled-job form of the agent log's retention, against the table
  // the deploy made - the entity is resolved from the INSTALLED model
  const purged = probe(`
    const cds = require("@sap/cds");
    (async () => {
      cds.model = cds.compile.for.nodejs(await cds.load("*"));
      await cds.connect.to("db");
      const { purgeAgentLog } = require("@cap2ui5/agent");
      console.log(await purgeAgentLog({ days: 1 }));
    })().catch((e) => { console.error(e); process.exit(1); });
  `, proj);
  check("purgeAgentLog( ) runs against the deployed cap2ui5.AgentLog", purged.ok && purged.out.split("\n").at(-1) === "0",
    purged.ok ? purged.out.split("\n").at(-1) : purged.why);

  // --- and it answers ------------------------------------------------------
  const server = spawn(process.execPath, [
    run(process.execPath, ["-p", `require.resolve("@sap/cds/bin/serve.js")`], proj).trim()],
    { cwd: proj, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  const kill = () => { try { process.kill(-server.pid, "SIGKILL"); } catch { /* gone */ } };

  try {
    // PORT=0: the OS picks a free port, CAP names it in its "server listening" line
    let port;
    for (let i = 0; i < 60 && !port; i++) {
      await sleep(1000);
      port = /server listening on[^\n]*?:\/\/[^:/\s']+:(\d+)/.exec(log)?.[1];
    }
    const up = Boolean(port);
    // A package broken enough not to boot is a FINDING, not a reason to abort:
    // aborting here loses the summary and buries the one useful line under a
    // stack and the whole server log.
    check("the server starts with the package installed", up,
      up ? "" : (log.match(/Error: [^\n]+/) ?? ["see the log below"])[0]);
    if (!up) {
      console.log(`\n--- server log (tail) ---\n${log.slice(-1200)}`);
      throw Object.assign(new Error("server did not start"), { reported: true });
    }

    // the startup hints (plugin/lib/hints.js) - what a developer reads to find
    // the first screen; printed once the apps have loaded, a write per line,
    // so wait for the LAST of them: the app's line can be in the log while the
    // login's is still in the pipe
    for (let i = 0; i < 20 && !/\[cap2ui5\] - development login/.test(log); i++) await sleep(250);
    check("the startup log names the app and the address that starts it",
      /\[cap2ui5\] - ZCL_PROBE\s+http:\/\/\S+\?app_start=ZCL_PROBE/.test(log),
      (log.match(/\[cap2ui5\] - ZCL_PROBE.*/) ?? ["no such line"])[0]);
    check("the startup log names the development login",
      /\[cap2ui5\] - development login: alice \(empty password\)/.test(log),
      (log.match(/\[cap2ui5\] - development login.*/) ?? ["no such line"])[0]);

    const pinned = JSON.parse(fs.readFileSync(path.join(ROOT, "plugin", "package.json"), "utf8"))
      .dependencies["@abap2ui5/node-runtime"];
    const [line = "", loaded] = log.match(/\[cap2ui5\] - @abap2ui5\/node-runtime (\S+) from .*proj[/\\]node_modules.*/) ?? [];
    check("the runtime that loads is the one the plugin pins, installed with it",
      loaded === pinned, line || `no runtime line (pinned: ${pinned})`);

    const url = `http://127.0.0.1:${port}`;
    const auth = { Authorization: "Basic " + Buffer.from("alice:").toString("base64"),
                   "Content-Type": "application/json" };
    const body = (id, event, model = {}) => JSON.stringify({ value: {
      S_FRONT: { ID: id, APP: "ZCL_PROBE", EVENT: event, T_EVENT_ARG: [],
                 ORIGIN: url, PATHNAME: "/rest/root/z2ui5",
                 SEARCH: id ? "" : "?app_start=ZCL_PROBE", HASH: "", CONFIG: {} },
      XX: {}, MODEL: model } });

    // the samples as a project gets them: every one in the package, nothing of
    // the gallery, the scripts or the tests, and each started from node_modules
    {
      const home=path.join(proj,"node_modules/@cap2ui5/samples");
      const apps=fs.readdirSync(path.join(home,"srv/apps")).filter(f=>/^z2ui5_cl_smp_app_[0-9]+[.]js$/.test(f));
      const here=fs.readdirSync(path.join(ROOT,"samples/srv/apps")).filter(f=>/^z2ui5_cl_smp_app_[0-9]+[.]js$/.test(f));
      check("the samples package carries every sample", published ? apps.length>=76 : apps.length===here.length, `${apps.length}`);
      const stray=["test","scripts","gallery",".github"].filter(d=>fs.existsSync(path.join(home,d)));
      check("the samples package carries no tests, scripts or gallery", stray.length===0, stray.join(" "));
      async function sample(app,id="",event="",data={}) {
        const r=await fetch(url+"/rest/root/z2ui5",{method:"POST",headers:auth,body:body(id,event,data).replaceAll("ZCL_PROBE",app)});
        if(!r.ok) throw Error(app+" returned "+r.status);
        return r.json();
      }
      for(const file of apps){
        const name=file.slice(0,-3).toUpperCase();
        const result=await sample(name);
        const xml=result.S_FRONT?.VIEWS?.MAIN?.XML;
        check(name,!!result.S_FRONT?.ID && (name.endsWith("_534") ? !xml : xml?.includes('title="abap2UI5 - ')));
        if(name.endsWith("_494")){
          const greet=await sample(name,result.S_FRONT.ID,"GREET",{NAME:"Ada"});
          check("sample GREET event",greet.MODEL?.GREETING==="Hello Ada!");
        }
      }
    }
    const page = await fetch(`${url}/rest/root/z2ui5?app_start=ZCL_PROBE`, { headers: auth });
    const html = await page.text();
    check("GET serves the bootstrap page", page.status === 200 && html.length > 5_000,
      `${page.status}, ${html.length} bytes`);

    check("the GET page carries the UI5 component itself",
      html.includes('"z2ui5/Component.js"'), html.includes('"z2ui5/Component.js"') ? "" : "no z2ui5/Component.js in the page");

    // and there is no static frontend route next to it - nothing to serve
    const shell = await fetch(`${url}/z2ui5/webapp/index.html`, { headers: auth });
    check("there is no static frontend route", shell.status === 404, String(shell.status));

    const start = await fetch(`${url}/rest/root/z2ui5`, { method: "POST", headers: auth, body: body("", "") });
    const j1 = await start.json();
    check("the start roundtrip answers with a draft and the model",
      start.status === 200 && /^[0-9A-F]{32}$/.test(j1.S_FRONT.ID) && j1.MODEL.NAME === "",
      JSON.stringify(j1.MODEL));

    const evt = await fetch(`${url}/rest/root/z2ui5`, { method: "POST", headers: auth,
      body: body(j1.S_FRONT.ID, "GO", { NAME: "Ada" }) });
    const j2 = await evt.json();
    const action = j2.S_FRONT?.ACTIONS?.[0];
    check("the event roundtrip runs the app against the stored draft",
      evt.status === 200 && JSON.stringify(action).includes("Hello, Ada!"), JSON.stringify(action));

    const abap = await fetch(`${url}/rest/root/z2ui5`, { method: "POST", headers: auth,
      body: body("", "").replace(/ZCL_PROBE/g, "ZCL_PROBE_ABAP") });
    const j3 = abap.status === 200 ? await abap.json() : {};
    check("the app abap2js translated starts, its field bound",
      abap.status === 200 && j3.MODEL?.NAME === "ABAP" && JSON.stringify(j3.S_FRONT?.VIEWS).includes("{/NAME}"),
      `${abap.status} ${JSON.stringify(j3.MODEL)}`);

    const anon = await fetch(`${url}/rest/root/z2ui5`, { method: "POST",
      headers: { "Content-Type": "application/json" }, body: body("", "") });
    check("an unauthenticated caller is refused", anon.status === 401, String(anon.status));

    // the agent endpoint: the project switched it on (cds.requires.cap2ui5.agent)
    const tool = async (name, args) => {
      const r = await fetch(`${url}/rest/root/z2ui5/mcp`, { method: "POST", headers: auth,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) });
      const text = r.status === 200 ? (await r.json()).result?.content?.[0]?.text ?? "" : `HTTP ${r.status}`;
      try { return JSON.parse(text); } catch { return { refused: text }; }
    };
    const snap = await tool("app_start", { app: "ZCL_PROBE" });
    check("the agent endpoint starts an app and answers its snapshot",
      snap.snapshotVersion === 1 && snap.fields?.[0]?.path === "/NAME", JSON.stringify(snap).slice(0, 200));
    const acted = snap.session ? await tool("app_act", { session: snap.session, values: { NAME: "Ada" }, event: "GO" }) : {};
    check("and operates it: the event runs the app as the user who called",
      JSON.stringify(acted.messages ?? []).includes("Hello, Ada!"), JSON.stringify(acted).slice(0, 200));
  } finally {
    kill();
  }
} catch (e) {
  // Anything that escaped a check: report it as one so the summary is still
  // the last thing printed and the exit code still means what it says.
  if (!e?.reported) check(`consumer-test itself failed`, false, String(e?.message ?? e));
} finally {
  if (KEEP) console.log(`consumer-test: kept ${dir}`);
  else fs.rmSync(dir, { recursive: true, force: true });
}

console.log(failures ? `\nconsumer-test: ${failures} FAILED` : `\nconsumer-test: OK`);
process.exit(failures ? 1 : 0);
