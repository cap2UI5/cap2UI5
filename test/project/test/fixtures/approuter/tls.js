// The approuter as its own approuter.js starts it, serving TLS itself with
// the key and certificate the test made (approuter.e2e.mjs): from 24.0.0 on
// its session cookie is `__Host-JSESSIONID`, which is Secure, and a request
// over plain HTTP is answered 403 before anything is routed.
const fs = require("node:fs");
const approuter = require("@sap/approuter");

approuter().start({
  httpsOptions: { key: fs.readFileSync(process.env.TLS_KEY), cert: fs.readFileSync(process.env.TLS_CERT) },
});
