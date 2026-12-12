// The transpiler's class format, in one place - what makes a JavaScript class
// one the framework calls as an ABAP class (an app, the draft store, the user
// exit), and what reads an ABAP method's signature. None of it is a published
// contract of @abaplint/transpiler; abi-gate.test.mjs holds every touchpoint.
//
// The runtime publishes it (srv/interop.mjs: registerClass( ), attribute( ),
// methodName( ), parameters( ), objectRef( )), held there against classes the
// transpiler emitted - so a transpiler bump fails in abap2UI5, not here.
// lib/runtime.js binds those exports at boot; a runtime without them
// (1.152.0 and before) gets the same functions, written here against the
// format as that runtime has it.

let api = null;                                  // the runtime's own, where it has them

/** the runtime booted - lib/runtime.js boot( ) */
function bindAbi(host) {
  api = typeof host?.registerClass === "function" && typeof host?.parameters === "function" ? host : null;
  return api !== null;
}

const VISIBILITY = { public: "U", protected: "O", private: "I" };
const KIND = { I: "importing", E: "exporting", C: "changing", R: "returning" };
const flag = (on) => (on ? "X" : " ");

/** cls as the ABAP class `name`, implementing `interfaces` - refused for a
 *  name the runtime has already, unless `replace` */
function registerClass(cls, options) {
  if (api) return api.registerClass(cls, options);
  const { name, interfaces = [], attributes = {}, replace = false } = options;
  const NAME = String(name).toUpperCase();
  const existing = abap.Classes[NAME];
  if (existing && existing !== cls && !replace) {
    throw new Error(`registerClass( ${NAME} ): the runtime has a class of that name already`);
  }
  cls.INTERNAL_TYPE = "CLAS";
  cls.INTERNAL_NAME = NAME;
  Object.defineProperty(cls, "name", { value: NAME.toLowerCase(), configurable: true });
  cls.IMPLEMENTED_INTERFACES = interfaces.map((i) => String(i).toUpperCase());
  cls.ATTRIBUTES = Object.fromEntries(Object.entries(attributes).map(([k, v]) => [k.toUpperCase(), v]));
  if (!Object.hasOwn(cls, "METHODS")) cls.METHODS = {};
  if (!Object.hasOwn(cls, "STATIC_SUPER")) cls.STATIC_SUPER = undefined;
  abap.Classes[NAME] = cls;
  return cls;
}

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
function attribute(type, { visibility = "public", constant = false, static: isStatic = false } = {}) {
  if (api) return api.attribute(type, { visibility, constant, static: isStatic });
  return { type, visibility: VISIBILITY[visibility], is_constant: flag(constant), is_class: flag(isStatic) };
}

/** the JavaScript name of an interface method: z2ui5_if_app$main */
const methodName = (interfaceName, method) => (api ? api.methodName(interfaceName, method)
  : `${String(interfaceName).toLowerCase()}$${String(method).toLowerCase()}`);

/** a method's parameters in declaration order: { name, kind, optional, type } -
 *  null where the class or the method is not there */
function parameters(className, method) {
  const cls = globalThis.abap?.Classes?.[String(className).toUpperCase()];
  if (!cls?.METHODS?.[String(method).toUpperCase()]) return null;
  if (api) return api.parameters(className, method);
  return Object.entries(cls.METHODS[String(method).toUpperCase()].parameters ?? {}).map(([name, p]) => ({
    name, kind: KIND[p.parm_kind] ?? p.parm_kind, optional: p.is_optional === "X", type: p.type,
  }));
}

/** a new box of a parameter's type */
function parameterBox(className, method, name) {
  const p = parameters(className, method)?.find((x) => x.name === name.toUpperCase());
  if (!p) throw new Error(`${className}=>${method}( ) has no parameter ${name} in this runtime`);
  return p.type();
}

/** a reference typed to the interface, holding the instance */
function objectRef(instance, interfaceName) {
  if (api) return api.objectRef(instance, interfaceName);
  const ref = new abap.types.ABAPObject({ qualifiedName: String(interfaceName).toUpperCase() });
  ref.set(instance);
  return ref;
}

/** a `TYPE REF TO data` box, as the transpiler declares one: a Character(4)
 *  stands in for the type, and `generic` says it is a placeholder - from
 *  @abaplint/runtime 2.15 on, `?=` checks the pointer against the type of a
 *  reference that is not generic. An older runtime ignores the flag. */
const genericDataRef = () => new abap.types.DataReference(new abap.types.Character(4), { generic: true });

/** whether the runtime's own interop is bound */
const published = () => api !== null;

module.exports = { bindAbi, registerClass, classInfo, attribute, methodName, parameters, parameterBox, objectRef, genericDataRef, published };
