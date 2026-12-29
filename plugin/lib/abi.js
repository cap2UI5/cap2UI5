// The transpiler's class format, in one place - what makes a JavaScript class
// one the framework calls as an ABAP class (an app, the draft store, the user
// exit), and what reads an ABAP method's signature. None of it is a published
// contract of @abaplint/transpiler; abi-gate.test.mjs holds every touchpoint.
//
// The runtime publishes it (srv/interop.mjs: registerClass( ), attribute( ),
// methodName( ), parameters( ), classOf( ), classInfo( ), objectRef( ), box)
// as part of its host contract (HOST_API, lib/runtime.js), held there
// against classes the transpiler emitted - so a transpiler bump fails in
// abap2UI5, not here. lib/runtime.js binds those exports at boot, and this
// module is the plugin's one door to them: no module of the plugin reads
// abap.Classes or a class's statics itself. What the plugin does read and
// build itself is the VALUE format - the boxes of abap.types an app's state
// is made of (lib/app/types.js, lib/app/flush.js); abi-gate.test.mjs holds
// that.

// The booted runtime, for the process and not for this module: a project can
// end up with two copies of the plugin (lib/define-exit.js says how), and an
// app defined through the second one is registered in the same runtime.
const HOST = Symbol.for("cap2ui5.host");

/** the runtime booted - lib/runtime.js boot( ) */
function bindAbi(host) {
  globalThis[HOST] = host;
}

const bound = () => {
  const host = globalThis[HOST];
  if (!host) throw new Error("[cap2ui5] the runtime is not booted yet - lib/runtime.js boot( )");
  return host;
};

/** cls as the ABAP class `name`, implementing `interfaces` - refused for a
 *  name the runtime has already, unless `replace` */
const registerClass = (cls, options) => bound().registerClass(cls, options);

/** A class or an interface of the runtime by its ABAP name - undefined for
 *  none, and before the boot: what a module asks to learn whether a name is
 *  taken, or whether the runtime is there at all. */
const classOf = (name) => globalThis[HOST]?.classOf(name);

/** the names of the runtime's global classes and interfaces */
const classNames = () => globalThis[HOST]?.classNames() ?? [];

/** What registerClass( ) - or the transpiler - made of a class: its ABAP
 *  name (null for none), interfaces and ATTRIBUTES. */
function classInfo(cls) {
  const info = globalThis[HOST]?.classInfo(cls);
  return {
    name: info?.name ?? null,
    interfaces: info?.interfaces ?? [],
    attributes: info?.attributes ?? {},
  };
}

/** an ATTRIBUTES entry: `type` makes the attribute's initial box */
const attribute = (type, options = {}) => bound().attribute(type, options);

/** the JavaScript name of an interface method: z2ui5_if_app$main */
const methodName = (interfaceName, method) => bound().methodName(interfaceName, method);

/** a method's parameters in declaration order: { name, kind, optional, type } -
 *  null where the class or the method is not there */
function parameters(className, method) {
  if (!classOf(className)) return null;
  try {
    return bound().parameters(className, method);
  } catch {
    return null;                                   // the class is there, the method is not
  }
}

/** a new box of a parameter's type */
function parameterBox(className, method, name) {
  const p = parameters(className, method)?.find((x) => x.name === name.toUpperCase());
  if (!p) throw new Error(`${className}=>${method}( ) has no parameter ${name} in this runtime`);
  return p.type();
}

/** a reference typed to the interface, holding the instance */
const objectRef = (instance, interfaceName) => bound().objectRef(instance, interfaceName);

/** the boxes the framework's parameters take: a string, an abap_bool, an
 *  integer - and an initial `TYPE REF TO data` */
const box = {
  string: (v) => bound().box.string(v),
  bool: (v) => bound().box.bool(v),
  integer: (n) => bound().box.integer(n),
};
const genericDataRef = () => bound().box.dataRef();

module.exports = {
  bindAbi, bound, registerClass, classOf, classNames, classInfo, attribute, methodName, parameters, parameterBox, objectRef, box,
  genericDataRef,
};
