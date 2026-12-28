// The transpiler's class format, in one place - what makes a JavaScript class
// one the framework calls as an ABAP class (an app, the draft store, the user
// exit), and what reads an ABAP method's signature. None of it is a published
// contract of @abaplint/transpiler; abi-gate.test.mjs holds every touchpoint.
//
// The runtime publishes it (srv/interop.mjs: registerClass( ), attribute( ),
// methodName( ), parameters( ), objectRef( )) as part of its host contract
// (HOST_API, lib/runtime.js), held there against classes the transpiler
// emitted - so a transpiler bump fails in abap2UI5, not here. lib/runtime.js
// binds those exports at boot, and this module is the plugin's one door to
// them. What it still reads of the format itself is classInfo( ) and the two
// boxes at the end; abi-gate.test.mjs holds those.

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

/** What registerClass( ) - or the transpiler - made of a class: its ABAP
 *  name (null for none), interfaces and ATTRIBUTES. Read here, so that no
 *  other module reads the format. */
function classInfo(cls) {
  return {
    name: cls?.INTERNAL_NAME ?? null,
    interfaces: cls?.IMPLEMENTED_INTERFACES ?? [],
    attributes: cls?.ATTRIBUTES ?? {},
  };
}

/** an ATTRIBUTES entry: `type` makes the attribute's initial box */
const attribute = (type, options = {}) => bound().attribute(type, options);

/** the JavaScript name of an interface method: z2ui5_if_app$main */
const methodName = (interfaceName, method) => bound().methodName(interfaceName, method);

/** a method's parameters in declaration order: { name, kind, optional, type } -
 *  null where the class or the method is not there */
function parameters(className, method) {
  const cls = globalThis.abap?.Classes?.[String(className).toUpperCase()];
  if (!cls?.METHODS?.[String(method).toUpperCase()]) return null;
  return bound().parameters(className, method);
}

/** a new box of a parameter's type */
function parameterBox(className, method, name) {
  const p = parameters(className, method)?.find((x) => x.name === name.toUpperCase());
  if (!p) throw new Error(`${className}=>${method}( ) has no parameter ${name} in this runtime`);
  return p.type();
}

/** a reference typed to the interface, holding the instance */
const objectRef = (instance, interfaceName) => bound().objectRef(instance, interfaceName);

/** a `TYPE REF TO data` box, as the transpiler declares one: a Character(4)
 *  stands in for the type, and `generic` says it is a placeholder - from
 *  @abaplint/runtime 2.15 on, `?=` checks the pointer against the type of a
 *  reference that is not generic. An older runtime ignores the flag. */
const genericDataRef = () => new abap.types.DataReference(new abap.types.Character(4), { generic: true });

module.exports = { bindAbi, bound, registerClass, classInfo, attribute, methodName, parameters, parameterBox, objectRef, genericDataRef };
