// The plugin's v1 adapter contract. Check complete groups BEFORE initialize()
// touches process state. A legacy host may omit interop in its entirety.
const INTEROP = ["registerClass", "attribute", "methodName", "parameters", "objectRef"];

function contractV1(host, requireOverlap = false) {
  function check(target, names) {
    const missing = names.filter(k => typeof target?.[k] !== "function");
    if (missing.length) throw new Error("[cap2ui5] runtime adapter v1 requires " + missing.join(", "));
  }
  check(host, ["initialize", "exclusive", "withSession"]);
  const interop = INTEROP.some(k => k in host);
  if (interop) check(host, INTEROP);
  if ("outside" in host || requireOverlap) check(host, ["outside"]);
  return Object.freeze({ version: 1, interop, overlap: typeof host.outside === "function" });
}

function frameworkV1(fw) {
  for (const [name, method] of [["cl_express_icf_shim", "run"], ["z2ui5_cl_ui5_srv_draft", "set_instance"],
    ["z2ui5_cl_ui5_app_cont", "set_serializer"]]) {
    if (typeof fw?.[name]?.[method] !== "function")
      throw new Error(`[cap2ui5] runtime adapter v1 requires ${name}.${method}`);
  }
  return fw;
}
module.exports = { contractV1, frameworkV1 };
