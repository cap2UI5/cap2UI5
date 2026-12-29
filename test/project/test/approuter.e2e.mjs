// The routes behind SAP's application router, in a browser.
//
// A real @sap/approuter in front of the test project, with the route a
// project writes for the plugin's paths (fixtures/approuter/xs-app.json):
// authenticationType xsuaa, and csrfProtection left at its default, on. The
// approuter then answers a POST without its token with 403 and
// `x-csrf-token: Required`; the frontend of the runtime fetches the token with
// a HEAD request and sends the roundtrip again (abap2UI5#2802). The plugin's
// README said so from reading the frontend's code - this is the run.
//
// The login is the approuter's own authorization-code flow against a stand-in
// for XSUAA below: it redirects back with a code and trades the code for a
// token. The approuter decodes that token for the session, it does not verify
// it; the CAP backend runs with dummy auth, so it does not either. What is
// under test is the approuter's session, its CSRF token and its forwarding -
// not the token.
//
// The approuter serves TLS, as it is reached on BTP: from 24.0.0 on its
// session cookie is `__Host-JSESSIONID`, which a browser takes over HTTPS
// only, and the approuter answers a request over plain HTTP with 403. The
// certificate is self-signed, made by `openssl` for this run and trusted by
// this browser context alone (fixtures/approuter/tls.js starts the approuter
// with it). SESSION_COOKIE_HOST_PREFIX=false would bring the old cookie and
// plain HTTP back - and test a mode a deployment does not run in.
//
// Runs with the browser test (`npm run test:browser`). UI5_DIST and
// UI5_BYPASS_CSP work as they do there (browser.e2e.mjs).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { URL } from "node:url";
import { chromium } from "playwright";
import { TEST_PROJECT, boot, freePort } from "./server.mjs";

const FIXTURE = path.join(TEST_PROJECT, "test", "fixtures", "approuter");
const DIST = process.env.UI5_DIST;
const MIME = { ".js": "application/javascript", ".css": "text/css", ".json": "application/json",
  ".properties": "text/plain", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf" };

/** XSUAA as far as the approuter's login needs it: /oauth/authorize sends the
 *  browser back with a code, /oauth/token answers a token for it. */
function standInUaa(port) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const calls = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://uaa");
    calls.push(`${req.method} ${u.pathname}`);
    if (u.pathname === "/oauth/authorize") {
      const back = new URL(u.searchParams.get("redirect_uri"));
      back.searchParams.set("code", "code");
      if (u.searchParams.has("state")) back.searchParams.set("state", u.searchParams.get("state"));
      res.writeHead(302, { Location: back.href });
      return res.end();
    }
    if (u.pathname === "/oauth/token") {
      req.resume();
      return req.on("end", () => {
        const now = Math.floor(Date.now() / 1000);
        const claims = { user_name: "alice", user_uuid: "alice", email: "alice@example.com", jti: "jti",
          iat: now, exp: now + 3600, zid: "test", ext_attr: { zdn: "test" }, scope: ["openid"] };
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ access_token: `${b64({ alg: "RS256", typ: "JWT" })}.${b64(claims)}.unsigned`,
          token_type: "bearer", expires_in: 3600, scope: "openid" }));
      });
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ calls, close: () => server.close() })));
}

/** A key and a self-signed certificate for 127.0.0.1, valid for this run. */
function selfSigned(dir) {
  const key = path.join(dir, "key.pem"), cert = path.join(dir, "cert.pem");
  try {
    execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
      "-keyout", key, "-out", cert, "-days", "2", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1"],
    { stdio: ["ignore", "ignore", "pipe"] });
  } catch (e) {
    throw new Error(`this test needs openssl, for the approuter's certificate: ${e.stderr?.toString().trim() || e.message}`);
  }
  return { key, cert };
}

let cap, uaa, router, routerOut = "", browser, tls;
let port;
before(async () => {
  tls = fs.mkdtempSync(path.join(os.tmpdir(), "cap2ui5-approuter-"));
  const { key, cert } = selfSigned(tls);
  cap = await boot("behind the approuter", { env: { CDS_REQUIRES_AUTH_KIND: "dummy" } });
  const uaaPort = freePort();
  uaa = await standInUaa(uaaPort);
  port = freePort();
  const xsuaa = { label: "xsuaa", name: "uaa", tags: ["xsuaa"], credentials: {
    clientid: "sb-cap2ui5", clientsecret: "secret", url: `http://127.0.0.1:${uaaPort}`,
    uaadomain: "127.0.0.1", xsappname: "cap2ui5", identityzone: "test", tenantmode: "dedicated" } };
  router = spawn(process.execPath, [path.join(FIXTURE, "tls.js")], {
    cwd: FIXTURE,
    env: { ...process.env, PORT: String(port), TLS_KEY: key, TLS_CERT: cert, VCAP_SERVICES: JSON.stringify({ xsuaa: [xsuaa] }),
      destinations: JSON.stringify([{ name: "backend", url: `http://127.0.0.1:${cap.port}`, forwardAuthToken: true }]) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  router.stdout.on("data", (d) => (routerOut += d));
  router.stderr.on("data", (d) => (routerOut += d));
  for (let i = 0; !routerOut.includes("Application router is listening"); i++) {
    if (router.exitCode !== null || i > 120) throw new Error(`the approuter did not start:\n${routerOut.slice(-1500)}`);
    await sleep(250);
  }
  browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
});
after(async () => {
  await browser?.close();
  router?.kill();
  uaa?.close();
  cap?.kill();
  if (tls) fs.rmSync(tls, { recursive: true, force: true });
});

test("a roundtrip through the approuter fetches its CSRF token and is answered", async () => {
  const context = await browser.newContext({ bypassCSP: process.env.UI5_BYPASS_CSP === "1", ignoreHTTPSErrors: true });
  if (DIST) {
    await context.route("https://sdk.openui5.org/**", async (route) => {
      const p = new URL(route.request().url()).pathname.replace(/^\/resources\/sap-ui-cachebuster\//, "/resources/");
      const file = path.join(DIST, "..", p);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404 });
      return route.fulfill({ path: file, contentType: MIME[path.extname(file)] ?? "application/octet-stream" });
    });
  }
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const route = [];                                   // what went to the plugin's route, in order
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (u.port !== String(port) || u.pathname !== "/rest/root/z2ui5") return;
    route.push({ method: r.request().method(), status: r.status(),
      sent: r.request().headers()["x-csrf-token"], answered: r.headers()["x-csrf-token"] });
  });

  await page.goto(`https://127.0.0.1:${port}/rest/root/z2ui5?app_start=ZCL_JS_HELLO`, { waitUntil: "domcontentloaded" });
  const input = page.locator("input.sapMInputBaseInner").first();
  await input.waitFor({ timeout: 60_000 });
  assert.deepEqual(uaa.calls, ["GET /oauth/authorize", "POST /oauth/token"], "the approuter's login");
  const session = (await context.cookies()).filter((c) => /JSESSIONID$/.test(c.name));
  assert.deepEqual(session.map((c) => [c.name, c.secure]), [["__Host-JSESSIONID", true]], "the approuter's session cookie");

  await input.fill("Router");
  await page.getByRole("button", { name: "Go", exact: true }).click();
  await page.locator(".sapMMessageBox, .sapMDialog").filter({ hasText: "Hello Router" }).waitFor({ timeout: 30_000 });
  assert.deepEqual(errors, [], "page errors");

  const posts = route.filter((r) => r.method !== "GET");
  // the first roundtrip carries no token: refused, the token fetched, sent again
  const refused = posts.findIndex((r) => r.status === 403);
  assert.ok(refused >= 0, `the approuter refused nothing: ${JSON.stringify(posts)}`);
  assert.equal(posts[refused].answered, "Required");
  const [fetch, again] = posts.slice(refused + 1);
  assert.deepEqual([fetch?.method, fetch?.sent?.toLowerCase(), fetch?.status], ["HEAD", "fetch", 200], JSON.stringify(posts));
  assert.ok(fetch.answered && fetch.answered !== "Required", "no token in the HEAD answer");
  assert.deepEqual([again?.method, again?.sent, again?.status], ["POST", fetch.answered, 200], JSON.stringify(posts));
  // every roundtrip after that has the token and gets through
  for (const r of posts.slice(refused + 3)) assert.equal(r.status, 200, JSON.stringify(posts));
  assert.equal(posts.filter((r) => r.status === 403).length, 1, JSON.stringify(posts));
  await context.close();
});
