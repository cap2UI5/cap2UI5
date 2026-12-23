// abap2js - an abap2UI5 app class as a cap2UI5 app module, line for line.
//
//   const { abap2js } = require("@cap2ui5/abap2js");
//   const { code } = abap2js(fs.readFileSync(file, "utf8"), { file });
//
//   npx --no-install cap2ui5 abap2js src/z2ui5_cl_my_app.clas.abap --out srv/apps
//
// WHY A TRANSLATION AND NOT THE TRANSPILER
//
// An ABAP app already runs in cap2UI5 without any of this: transpiled by
// @abaplint/transpiler it is a class of boxed values and await chains. It
// runs, and nobody reads it. This writes the class a person would write - a
// defineApp( ) class whose client is z2ui5_if_client by its own names and
// whose view is built with z2ui5_cl_ui5_view_builder, called as ABAP calls
// them. That API is what makes a translation that keeps every line possible
// at all, and it is why only the APP is translated: the framework underneath
// stays upstream's transpiled ABAP.
//
// NARROW ON PURPOSE - IT REFUSES RATHER THAN GUESSES
//
// A translator for the whole language was built once, for the framework
// itself (cap2UI5/builder-abap2UI5-js, archived with ADR-008), and it broke
// exactly where ABAP is not JavaScript: RTTI, CALL TRANSFORMATION, dynamic
// calls, Open SQL. An app needs none of that. This file knows the part of
// ABAP an abap2UI5 app uses, and for anything else - an unknown statement,
// an identifier it cannot place, a field-symbol - it stops with the file, the
// row and the column and says what it met. A translation that comes out is
// meant to BEHAVE as the ABAP class does; abap2UI5's samples are held to that
// by running the transpiled original and the translation side by side.
//
// LINE FOR LINE
//
// A statement starts at the column the ABAP statement starts at and breaks
// where the ABAP breaks: a view chain keeps one call per line, VALUE #( ) one
// row per line, and the padding that aligns `v =` in ABAP aligns `v:` here.
// Comments come along; texts are never touched.
//
// WHAT JAVASCRIPT FORCES (the same list as the client's README)
//
// - _bind( ) takes a field's NAME: client->_bind( s_order-customer ) is
//   client._bind("s_order-customer"). A _bind( ) of anything but an
//   attribute path is refused.
// - nav_app_call( NEW zcl_app( ) ) names the app: nav_app_call("ZCL_APP").
// - app_state_get_href( ) and get_app( id ) are awaited, in an async main( );
//   in any other method they are refused.
// - A read of a table or structure field is a copy (lib/app/proxy.js), so a
//   write to a component of an attribute assigns the whole structure again.
// - abap_bool is a boolean; in a string template it prints as ABAP prints
//   it, "X" or nothing.
// - A number converted to a string - CONV string( ), a move into a string,
//   an operand of && - has its sign in front ("-5"), where ABAP's conversion
//   puts it behind ("5-"); a TYPE p keeps its decimals ("1.50").
//
// WHAT ABAP DOES THAT `=` DOES NOT
//
// ABAP's `=` copies a structure or table, all the way down, and converts a
// value into the type of its target. JavaScript's shares the object and
// converts nothing. So a structure or table stored in a local, a row or a
// component is a copy (copyExpr( )), a value stored in a local is converted
// as ABAP's MOVE converts it (stored( )), and where a short expression cannot
// get the conversion right - a number into a TYPE c, rounding into a TYPE p -
// it is refused.
"use strict";

const fs = require("fs");
const path = require("path");

// The ABAP parser - a dependency of this package, and of nothing the plugin
// loads to serve apps.
const abaplint = require("@abaplint/core");
const A = () => abaplint;

class Abap2jsError extends Error {
  constructor(message, file, token) {
    const at = token ? `${file}:${token.getRow()}:${token.getCol()}` : file;
    super(`${at} - ${message}`);
    this.name = "Abap2jsError";
    this.file = file;
    if (token) Object.assign(this, { row: token.getRow(), col: token.getCol() });
  }
}

const kind = (n) => n.get().constructor.name;
const isToken = (n) => n instanceof A().Nodes.TokenNode || n instanceof A().Nodes.TokenNodeRegex;
const text = (n) => (isToken(n) ? n.get().getStr() : n.concatTokens());
const lc = (s) => String(s).toLowerCase();
const tokensOf = (n) => (isToken(n) ? [n.get()] : n.getTokens());
const firstToken = (n) => tokensOf(n)[0];
const child = (n, k) => n.getChildren().find((c) => !isToken(c) && kind(c) === k);
const children = (n, k) => n.getChildren().filter((c) => !isToken(c) && kind(c) === k);
const hasWord = (n, w) => n.getChildren().some((c) => isToken(c) && lc(text(c)) === w);

// Words JavaScript reserves; an ABAP local or parameter of that name gets a
// trailing underscore. Attributes and components are always behind a `.`.
const RESERVED = new Set(("break case catch class const continue debugger default delete do else enum export " +
  "extends false finally for function if import in instanceof new null return super switch this throw true " +
  "try typeof var void while with yield let static implements interface package private protected public " +
  "await arguments eval undefined").split(" "));
const jsName = (name) => (RESERVED.has(lc(name)) ? `${name}_` : name);

// JavaScript ends a line - and so a `//` comment - at \n, \r, U+2028 and
// U+2029; ABAP ends one at \n only. A comment that carried one of the others
// through would end early and run the rest of the ABAP comment as code, so
// whatever lands behind `//` goes through lineText( ), and a string literal
// spells the two Unicode separators as escapes.
const LINE_BREAKS = /[\n\r\u2028\u2029]/g;
const lineText = (s) => String(s).replace(LINE_BREAKS, " ");
/** The module-level helpers a translation adds where its code uses them. */
const HELPERS = {
  roundP: ["// a TYPE p keeps its decimals: ABAP rounds half away from zero",
    "const _roundP = (v, d) => Math.sign(v) * Math.round(Number((Math.abs(v) * 10 ** d).toPrecision(15))) / 10 ** d;"],
  row: ["// itab[ n ]: a row that is not there raises CX_SY_ITAB_LINE_NOT_FOUND in ABAP",
    "const _row = (t, i) => {",
    "  if (!Number.isInteger(i) || i < 1 || i > t.length) throw new Error(`CX_SY_ITAB_LINE_NOT_FOUND: the table has no row ${i}`);",
    "  return t[i - 1];",
    "};"],
  sub: ["// substring( ): outside the text ABAP raises CX_SY_RANGE_OUT_OF_BOUNDS",
    "const _sub = (s, off, len) => {",
    "  if (!(off >= 0 && off <= s.length && (len === undefined || (len >= 0 && off + len <= s.length)))) {",
    "    throw new Error(`CX_SY_RANGE_OUT_OF_BOUNDS: substring( off = ${off}${len === undefined ? \"\" : ` len = ${len}`} ) of a text of ${s.length}`);",
    "  }",
    "  return s.substr(off, len);",
    "};"],
  upper: ["// ABAP changes case one character at a time: ß stays ß, where JavaScript writes SS",
    "const _upper = (s) => Array.from(s, (c) => (c.toUpperCase().length === 1 ? c.toUpperCase() : c)).join(\"\");"],
  lower: ["// ABAP changes case one character at a time: İ becomes i, not two characters",
    "const _lower = (s) => Array.from(s, (c) => (c.toLowerCase().length === 1 ? c.toLowerCase() : c)).join(\"\");"],
};

const jsString = (s) => JSON.stringify(s).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** An ABAP literal as JavaScript. A backquote literal is a string; a quote
 *  literal is type c, whose trailing blanks ABAP drops wherever it becomes a
 *  string. Where a boolean is expected, 'X' and ' ' are abap_true/false. */
function literalJs(n, expected, fail) {
  const s = text(n).trim();
  // a TYPE n or c takes the literal as ABAP fits it: '5' into n LENGTH 3 is
  // '005', 'abcd' into c LENGTH 3 'abc' - a constant or DEFAULT kept it as written
  // (a number into a c is right-aligned by ABAP: stored( ) refuses it)
  if (expected?.k === "numc" || (expected?.k === "char" && !/^-?\d+$/.test(s))) {
    const len = expected.length;
    let v = /^-?\d+$/.test(s) ? String(Math.abs(Number(s))) : null;
    if (v === null) {
      if (s.startsWith("`") && s.endsWith("`")) v = s.slice(1, -1).replace(/``/g, "`");
      else if (s.startsWith("'")) v = s.slice(1, s.lastIndexOf("'")).replace(/''/g, "'");
      else fail(`the literal ${s} is not supported`);
    }
    if (expected.k === "char") return jsString(v.slice(0, len).replace(/ +$/, ""));
    if (!/^\d*$/.test(v.trim())) fail(`${s} into a TYPE n - ABAP keeps only its digits`);
    return jsString(v.trim().padStart(len, "0").slice(-len));
  }
  if (/^-?\d+$/.test(s.replace(/\s+/g, ""))) {
    // 010 is ten in ABAP - and an octal literal JavaScript refuses in a class body
    const num = s.replace(/\s+/g, "").replace(/^(-?)0+(?=\d)/, "$1");
    // a number where a string is expected is a string - as CONV string( )
    // gives it, the sign in front (README)
    return expected?.k === "string" ? jsString(String(Number(num))) : num;
  }
  let value;
  if (s.startsWith("`") && s.endsWith("`")) value = s.slice(1, -1).replace(/``/g, "`");
  else if (s.startsWith("'")) value = s.slice(1, s.lastIndexOf("'")).replace(/''/g, "'").replace(/ +$/, "");
  else fail(`the literal ${s} is not supported`);
  if (expected?.k === "bool" && (value === "X" || value === "")) return value === "X" ? "true" : "false";
  // a text where a number is expected is the number ABAP converts it to -
  // written with the digits the ABAP has, rounded as ABAP rounds into the type
  if (NUMERIC.has(expected?.k)) {
    const v = value.trim();
    if (v === "") return "0";
    if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(v)) fail(`${s} is no number - ABAP cannot convert it either`);
    let out = expected.k === "float" ? v : roundDecimal(v, expected.k === "int" ? 0 : expected.decimals);
    out = out.replace(/^\+/, "").replace(/^(-?)0+(?=\d)/, "$1").replace(/\.$/, "");
    if (out.replace(/\D/g, "").replace(/^0+/, "").length > 15) fail(`${s} has more digits than a JavaScript number holds`);
    return out === "-0" ? "0" : out;
  }
  return jsString(value);
}

/** A decimal number, as digits, rounded to `decimals` places half away from
 *  zero - ABAP's rounding into an integer or a TYPE p. */
function roundDecimal(v, decimals) {
  const neg = v.startsWith("-");
  const [int, frac = ""] = v.replace(/^[+-]/, "").split(".");
  if (frac.length <= decimals) return v;
  const digits = BigInt((int || "0") + frac.slice(0, decimals)) + (frac[decimals] >= "5" ? 1n : 0n);
  const str = digits.toString().padStart(decimals + 1, "0");
  const out = decimals ? `${str.slice(0, -decimals)}.${str.slice(-decimals)}` : str;
  return (neg && /[1-9]/.test(out) ? "-" : "") + out;
}

// ------------------------------------------------------------------ parsing
function parse(source, file) {
  const { Registry, Config, MemoryFile } = A();
  const reg = new Registry(new Config(JSON.stringify({
    global: { files: "/**/*.*" }, syntax: { version: "v758", errorNamespace: "." }, rules: {},
  })));
  reg.addFile(new MemoryFile(file, source));
  reg.parse();
  const obj = reg.getFirstObject();
  const af = obj?.getABAPFiles?.()[0];
  if (!af) throw new Abap2jsError("no ABAP class or interface in this file", file);
  const unknown = af.getStatements().find((s) => kind(s) === "Unknown");
  if (unknown) throw new Abap2jsError(`ABAP syntax error: ${unknown.concatTokens().slice(0, 60)}`, file, unknown.getFirstToken());
  return af;
}

/** The source with every name lowercase: ABAP names are not case-sensitive,
 *  JavaScript's are - `ls-Name` and `ls-name` were two properties, and a
 *  parameter declared IV_FIRST was another than the iv_first a call named.
 *  Literals ('…', `…`, the text of |…|) and comments keep their case; the
 *  length of every line is kept, so a refusal's row and column still hold. */
function lowerNames(src) {
  let out = "";
  let i = 0;
  const n = src.length;
  // modes: a stack of "code" | "template"; code inside a template ends at its }
  const stack = ["code"];
  let lineStart = true;
  while (i < n) {
    const c = src[i];
    const mode = stack[stack.length - 1];
    if (mode === "template") {
      if (c === "\\" && i + 1 < n) { out += c + src[i + 1]; i += 2; continue; }
      if (c === "|") { stack.pop(); out += c; i++; continue; }
      if (c === "{") { stack.push("code"); out += c; i++; continue; }
      out += c; i++;
      continue;
    }
    if (c === "\n") { out += c; i++; lineStart = true; continue; }
    if (lineStart && c === "*") {
      const end = src.indexOf("\n", i);
      const stop = end < 0 ? n : end;
      out += src.slice(i, stop); i = stop;
      continue;
    }
    lineStart = false;
    if (c === '"') {
      const end = src.indexOf("\n", i);
      const stop = end < 0 ? n : end;
      out += src.slice(i, stop); i = stop;
      continue;
    }
    if (c === "'" || c === "`") {
      let j = i + 1;
      while (j < n) {
        if (src[j] === c) {
          if (src[j + 1] === c) { j += 2; continue; }
          break;
        }
        if (src[j] === "\n") break;
        j++;
      }
      out += src.slice(i, j + 1); i = j + 1;
      continue;
    }
    if (c === "|") { stack.push("template"); out += c; i++; continue; }
    if (c === "}" && stack.length > 1) { stack.pop(); out += c; i++; continue; }
    out += c.toLowerCase(); i++;
  }
  return out;
}

// -------------------------------------------------------------------- types
//
// { k: "string" | "int" | "float" | "bool" | "xstring" | "date" | "time" }
// { k: "packed", length, decimals }  { k: "char" | "numc", length }
// { k: "struct", name, owner, fields: [{ name, type, gap, comments }] }
// { k: "table", row }  { k: "ref", to }  { k: "unknown", name }
const BUILTIN = {
  string: { k: "string" }, sstring: { k: "string" }, xstring: { k: "xstring" },
  i: { k: "int" }, int1: { k: "int" }, int2: { k: "int" }, int4: { k: "int" }, int8: { k: "int" }, b: { k: "int" }, s: { k: "int" },
  f: { k: "float" }, decfloat16: { k: "float" }, decfloat34: { k: "float" },
  abap_bool: { k: "bool" }, abap_boolean: { k: "bool" }, boolean: { k: "bool" }, xfeld: { k: "bool" },
  flag: { k: "bool" }, xsdboolean: { k: "bool" }, boole_d: { k: "bool" },
  d: { k: "date" }, t: { k: "time" },
  string_table: { k: "table", row: { k: "string" } },
};
// the types whose values JavaScript copies on `=` - a reference is copied as
// the reference, as ABAP does
const SCALAR = new Set(["string", "int", "float", "bool", "xstring", "date", "time", "packed", "char", "numc", "ref"]);
const NUMERIC = new Set(["int", "float", "packed"]);
// What z2ui5_if_client still declares in the runtime the plugin pins and the
// client does not have - refused in the words of a method the interface
// lacks, which is what the runtimes after it answer on their own. abap2UI5
// removed the windowed table after 1.152.0 (abap2UI5#3160); the pin is
// 1.152.0. Delete the entry with the pin bump - nav.test.mjs fails then and
// says so.
const NOT_WIRED = {
  window_bind_tab: "abap2UI5 removed the windowed table after 1.152.0, and the client of cap2UI5 does not have it: " +
    "bind the rows the screen shows with _bind( ) and read the next page on an ordinary event",
};
const TEXT = new Set(["string", "char", "numc"]);
/** Whether a Source is one literal, '5' or `text` or 42 */
const isLiteral = (src) => src.getChildren().length === 1 && kind(src.getChildren()[0]) === "Constant";
/** Whether a Source is arithmetic at its top: a + b, not ( a + b ) && c */
const isArith = (src) => src.getChildren().some((p) => !isToken(p) && kind(p) === "ArithOperator");
/** Why a TYPE p calculated cannot be printed with the p's decimals */
const CALCULATED = "its decimals are ABAP's calculation type's";
/** js, or js in parentheses where a method call on it would bind to its last part */
const wrapJs = (js) => (/^(?!\d)[\w$.]+(\(\))?$|^"[^"]*"$/.test(js) ? js : `(${js})`);   // a number is wrapped: 42.length is a syntax error
const sized = (name, length, decimals) => {
  if (name === "c") return { k: "char", length: length ?? 1 };
  if (name === "n") return { k: "numc", length: length ?? 1 };
  if (name === "p") return { k: "packed", length: length ?? 8, decimals: decimals ?? 0 };
  return null;
};

// ------------------------------------------------------------- the library
//
// Types another class declares - `z2ui5_cl_smp_app_489=>ty_s_result`, or
// the client's own `z2ui5_if_client=>ty_s_get`, whose components decide how
// client->get( )-check_on_navigated prints - are read from that class's
// source. The framework's are the sources @abap2ui5/node-runtime ships in
// downport/, which is what its transpiled output was made from - the runtime
// @cap2ui5/cds-plugin pins and serves, found through the plugin, so a class is
// translated against the framework the project runs.
function runtimeSources() {
  try {
    const plugin = path.dirname(require.resolve("@cap2ui5/cds-plugin/package.json"));
    const pkg = require.resolve("@abap2ui5/node-runtime/package.json", { paths: [plugin] });
    const dir = path.join(path.dirname(pkg), "downport");
    return fs.existsSync(dir) ? dir : null;
  } catch {
    return null;
  }
}
function indexDir(dir, index) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) indexDir(p, index);
    else if (/\.(clas|intf)\.abap$/.test(e.name)) {
      const name = e.name.split(".")[0];
      if (!index.has(name)) index.set(name, p);
    }
  }
  return index;
}
function library(lib = []) {
  const dirs = [...lib];
  const rt = runtimeSources();
  if (rt) dirs.push(rt);
  const index = new Map();
  for (const d of dirs) if (fs.existsSync(d)) indexDir(d, index);
  const models = new Map();
  return {
    frameworkFound: !!rt,
    frameworkDir: rt,                    // the downport/ read for the framework's types
    model(name) {
      const key = lc(name);
      if (!models.has(key)) {
        const file = index.get(key);
        models.set(key, file ? readModel(parse(fs.readFileSync(file, "utf8"), path.basename(file)),
          path.basename(file), this, false) : null);
      }
      return models.get(key);
    },
  };
}

// ------------------------------------------------------- the class, as data
function readModel(af, file, lib, strict, at = {}) {
  const m = {
    file, lib, strict, name: null, isInterface: false, header: [], types: new Map(), typeOrder: [],
    constants: new Map(), constOrder: [], attributes: [], methods: new Map(), impls: [], interfaces: [],
  };
  const fail = (msg, tok) => {
    if (strict) throw new Abap2jsError(msg, file, tok);
  };
  let section = "public";
  let comments = [];
  const take = () => { const c = comments; comments = []; return c; };
  const stack = [];
  let impl = null;
  let inDefinition = false;

  for (const s of af.getStatements()) {
    const k = kind(s);
    at.node = s;
    if (impl) {
      if (k === "EndMethod") { impl.end = s; m.impls.push(impl); impl = null; continue; }
      impl.body.push(s);
      continue;
    }
    if (k === "Comment") { comments.push(s); continue; }
    switch (k) {
      case "ClassDefinition": {
        m.name = text(child(s, "ClassName"));
        m.header = take();
        inDefinition = true;
        if (hasWord(s, "inheriting") || s.findDirectExpression(A().Expressions.SuperClassName)) {
          fail("a class that inherits is not supported", s.getFirstToken());
        }
        break;
      }
      case "Interface":
        m.name = text(s.findDirectExpression(A().Expressions.InterfaceName));
        m.isInterface = true;
        m.header = take();
        inDefinition = true;
        break;
      case "Public": case "Protected": case "Private":
        section = lc(k);
        take();
        break;
      case "InterfaceDef":
        m.interfaces.push(lc(text(child(s, "InterfaceName"))));
        take();
        break;
      case "TypeBegin": case "DataBegin": case "ConstantBegin": {
        const nameNode = s.findDirectExpression(A().Expressions.NamespaceSimpleName) ?? s.findDirectExpression(A().Expressions.DefinitionName);
        stack.push({ kind: k.replace("Begin", ""), name: text(nameNode), fields: [], stmt: s, comments: take(), section });
        break;
      }
      case "TypeEnd": case "DataEnd": case "ConstantEnd": {
        const top = stack.pop();
        const struct = { k: "struct", name: top.name, owner: m, fields: top.fields };
        if (stack.length) {
          stack.at(-1).fields.push({ name: top.name, type: struct, gap: 1, comments: top.comments, stmt: top.stmt });
        } else {
          register(m, top.kind, top.name, struct, top.stmt, top.comments, top.section);
        }
        break;
      }
      case "IncludeType": {
        if (hasWord(s, "as") || hasWord(s, "renaming")) {
          fail("INCLUDE TYPE ... AS / RENAMING WITH SUFFIX is not supported", s.getFirstToken());
          break;
        }
        const t = resolveType(m, text(child(s, "TypeName")), s.getFirstToken());
        if (t.k !== "struct") { fail("INCLUDE TYPE of a type that is no structure", s.getFirstToken()); break; }
        // flat, as in ABAP - `include` remembers where the components came from
        stack.at(-1)?.fields.push(...t.fields.map((f) => ({ ...f, comments: [], include: t })));
        break;
      }
      case "Type": case "Data": case "Constant": {
        const decl = declaration(m, s);
        if (!decl) break;
        const cmts = take();
        if (stack.length) stack.at(-1).fields.push({ ...decl, comments: cmts, stmt: s });
        else register(m, k, decl.name, decl.type, s, cmts, section, decl);
        break;
      }
      case "MethodDef":
        // abaplint files CLASS-METHODS under MethodDef as well - there is no
        // ClassMethods statement - so a static method was read as an instance
        // method and translated as one, its `zcl_x=>factory( )` calls refused
        // elsewhere or not at all. Its first token tells the two apart.
        if (lc(s.getFirstToken().getStr()) === "class") {
          fail("CLASS-METHODS is not supported", s.getFirstToken());
          take();
          break;
        }
        methodDef(m, s, take(), section);
        break;
      case "ClassData": case "ClassDataBegin":
        fail("CLASS-DATA is not supported", s.getFirstToken());
        take();
        break;
      case "EndClass": case "EndInterface":
        if (inDefinition) { inDefinition = false; take(); }
        break;
      case "ClassImplementation":
        take();
        break;
      case "MethodImplementation":
        impl = { name: text(child(s, "MethodName")), start: s, body: [], comments: take() };
        break;
      default:
        fail(`${k} is not supported in a class definition`, s.getFirstToken());
        take();
    }
  }
  return m;
}

function register(m, k, name, type, stmt, comments, section, decl) {
  if (k === "Type") {
    m.types.set(lc(name), { name, type, stmt, comments });
    m.typeOrder.push(lc(name));
  } else if (k === "Constant") {
    m.constants.set(lc(name), { name, type, value: decl?.value, stmt, comments });
    m.constOrder.push(lc(name));
  } else {
    m.attributes.push({ name, type, section, stmt, comments, value: decl?.value,
      gap: decl?.gap ?? 1, isStatic: kind(stmt) === "ClassData" });
  }
}

/** One TYPES / DATA / CONSTANTS entry: its name, type and VALUE, and the
 *  padding between name and TYPE - the column the ABAP aligned. */
function declaration(m, s) {
  const E = A().Expressions;
  const def = s.findDirectExpression(E.DataDefinition) ?? s;
  const nameNode = def.findDirectExpression(E.DefinitionName) ?? def.findDirectExpression(E.NamespaceSimpleName);
  if (!nameNode) {
    if (m.strict) throw new Abap2jsError(`${kind(s)} without a name`, m.file, s.getFirstToken());
    return null;
  }
  const typeNode = def.findDirectExpression(E.Type) ?? def.findDirectExpression(E.TypeTable);
  const type = typeNode ? typeOf(m, typeNode, def) : { k: "unknown", name: "" };
  const valueNode = def.findDirectExpression(E.Value);
  const nameTok = nameNode.getLastToken();
  const next = typeNode ? typeNode.getFirstToken() : null;
  const gap = next && next.getRow() === nameTok.getRow()
    ? Math.max(1, next.getCol() - nameTok.getCol() - nameTok.getStr().length) : 1;
  return { name: text(nameNode), type, gap, value: valueNode };
}

/** `node` is the TYPE part; `around` the statement or definition it sits in,
 *  which is where abaplint puts LENGTH and DECIMALS. */
function typeOf(m, node, around = node) {
  const E = A().Expressions;
  const words = node.getChildren().filter(isToken).map((t) => lc(text(t)));
  const nameNode = node.findFirstExpression(E.TypeName);
  const tok = node.getFirstToken();
  if (words[0] === "like") return { k: "unknown", name: text(node) };
  // The row type of a table: a REF TO, a named type - or none. `TYPE ANY
  // TABLE` and `TYPE STANDARD TABLE` without OF are generic and name no row,
  // and reading the name that was not there crashed the type reader with a
  // TypeError ("please report it") on every class with a
  // `CLASS-METHODS factory IMPORTING t_range TYPE ANY TABLE` - four of
  // abap2UI5's own popups - instead of refusing the class for the CLASS-METHODS.
  const rowOf = () => {
    if (!nameNode) return { k: "unknown", name: text(node) };
    return words.includes("ref") ? { k: "ref", to: lc(text(nameNode)) } : resolveType(m, text(nameNode), tok);
  };
  if (kind(node) === "TypeTable" && words.includes("range")) return { k: "range" };
  if (kind(node) === "TypeTable" || words.includes("table")) {
    return { k: "table", row: rowOf(), sorted: words.includes("sorted") || words.includes("hashed") };
  }
  if (words.includes("ref")) return { k: "ref", to: lc(text(nameNode)) };
  if (!nameNode) return { k: "unknown", name: text(node) };
  const name = lc(text(nameNode));
  const len = (node.findDirectExpression(E.Length) ?? around.findDirectExpression(E.Length))?.findFirstExpression(E.Integer);
  const dec = (node.findDirectExpression(E.Decimals) ?? around.findDirectExpression(E.Decimals))?.findFirstExpression(E.Integer);
  return sized(name, len ? +text(len) : undefined, dec ? +text(dec) : undefined) ?? resolveType(m, name, tok);
}

function resolveType(m, raw, tok) {
  const name = lc(raw);
  if (name.includes("=>")) {
    const [cls, sub] = name.split("=>");
    const other = lc(cls) === lc(m.name) ? m : m.lib.model(cls);
    return other ? resolveType(other, sub, tok) : { k: "unknown", name };
  }
  if (m.types.has(name)) return m.types.get(name).type;
  if (BUILTIN[name]) return BUILTIN[name];
  return sized(name) ?? { k: "unknown", name };
}

function methodDef(m, s, comments, section) {
  const E = A().Expressions;
  const name = text(child(s, "MethodName"));
  const params = (expr) => (s.findDirectExpression(expr)?.findAllExpressions(E.MethodParam) ?? []).map((p) => ({
    name: text(p.findDirectExpression(E.MethodParamName)),
    type: typeOf(m, p.findDirectExpression(E.TypeParam) ?? p),
  }));
  const importing = [];
  const imp = s.findDirectExpression(E.MethodDefImporting);
  if (imp) {
    for (const c of imp.getChildren()) {
      if (isToken(c)) continue;
      const opt = kind(c) === "MethodParamOptional";
      const p = opt ? c.findDirectExpression(E.MethodParam) : kind(c) === "MethodParam" ? c : null;
      if (!p) continue;
      const def = opt ? c.findDirectExpression(E.Default) : null;
      importing.push({
        name: text(p.findDirectExpression(E.MethodParamName)),
        type: typeOf(m, p.findDirectExpression(E.TypeParam) ?? p),
        optional: opt && (hasWord(c, "optional") || !!def),
        default: def ?? null,
        byValue: lc(p.getFirstToken().getStr()) === "value",
      });
    }
    const pref = imp.getChildren().findIndex((c) => isToken(c) && lc(text(c)) === "preferred");
    if (pref >= 0) importing.preferred = lc(text(imp.getChildren()[pref + 2]));
  }
  const ret = s.findDirectExpression(E.MethodDefReturning);
  const out = [...params(E.MethodDefExporting), ...params(E.MethodDefChanging)];
  m.methods.set(lc(name), {
    name, section, comments, importing, out,
    returning: ret ? { name: text(ret.findDirectExpression(E.MethodParamName)), type: typeOf(m, ret.findDirectExpression(E.TypeParam)) } : null,
    stmt: s,
  });
}

const SORTED = "a SORTED or HASHED table is not supported - ABAP keeps its rows in key order and refuses a " +
  "duplicate key, an array does neither";

// ------------------------------------------------------ the module, emitted
function abap2js(source, options = {}) {
  const file = options.file ? path.basename(options.file) : classFile(source);
  const af = parse(lowerNames(source), file);
  const lib = options.library ?? library(options.lib);
  if (!lib.frameworkFound) {
    throw new Abap2jsError("@abap2ui5/node-runtime carries no downport/ - the client's ABAP types are read from there", file);
  }
  // where the translation is - so that a slip of the translator itself, a
  // TypeError on a statement it did not expect, still names the row
  const at = { node: null };
  try {
    const m = readModel(af, file, lib, true, at);
    if (m.isInterface) throw new Abap2jsError("an interface is not an app - give the class that implements z2ui5_if_app", file);
    if (!m.interfaces.includes("z2ui5_if_app")) throw new Abap2jsError("the class does not implement z2ui5_if_app", file);
    const other = m.interfaces.filter((i) => i !== "z2ui5_if_app");
    if (other.length) throw new Abap2jsError(`INTERFACES ${other.join(", ")}: only z2ui5_if_app is supported`, file);
    const g = new Generator(af, m, options, at);
    return { name: m.name.toUpperCase(), code: g.module() };
  } catch (e) {
    if (e instanceof Abap2jsError) throw e;
    const err = new Abap2jsError(`abap2js failed on this statement (${e.message}) - not translated; ` +
      "this is abap2js's own limit, please report it", file, at.node ? firstToken(at.node) : undefined);
    err.cause = e;
    throw err;
  }
}

/** The abapGit file name a class source would have, for sources passed as text. */
function classFile(source) {
  const hit = /^\s*CLASS\s+(\S+)\s+DEFINITION\b/im.exec(source);
  if (!hit) throw new Abap2jsError("no CLASS ... DEFINITION in the source", "(source)");
  return `${lc(hit[1])}.clas.abap`;
}

class Generator {
  constructor(af, model, options, at = {}) {
    this.at = at;
    this.af = af;
    this.m = model;
    this.file = model.file;
    this.options = options;
    this.imports = new Set(["defineApp"]);
    this.helpers = new Set();          // module-level helpers the code uses, by their key in HELPERS
    const code = af.getTokens().filter((t) => !(t instanceof A().Tokens.Comment) && !(t instanceof A().Tokens.Pragma));
    this.rowStart = new Set();
    this.prev = new Map();
    let row = -1;
    for (const [i, t] of code.entries()) {
      if (t.getRow() !== row) { this.rowStart.add(t); row = t.getRow(); }
      if (i) this.prev.set(t, code[i - 1]);
    }
    this.used = new Set();          // row-start tokens a line break was already emitted for
    this.comments = new Map();      // row -> comment statement, for comments INSIDE a statement
    for (const s of af.getStatements()) if (kind(s) === "Comment") this.comments.set(s.getFirstToken().getRow(), s);
    this.emittedComments = new Set();
  }

  fail(message, node) {
    throw new Abap2jsError(message, this.file, node ? firstToken(node) : undefined);
  }

  // ---------------------------------------------------------------- layout
  /** The line break the ABAP has in front of this token, with the comments
   *  that sit on the rows it skips - or nothing. */
  breakAt(tok) {
    if (!tok || !this.rowStart.has(tok) || this.used.has(tok)) return "";
    this.used.add(tok);
    const before = this.prev.get(tok);
    let out = "";
    if (before) {
      for (let r = before.getRow() + 1; r < tok.getRow(); r++) {
        const c = this.comments.get(r);
        if (c && !this.emittedComments.has(c)) {
          this.emittedComments.add(c);
          const line = this.comment(c);
          if (line !== null) out += `\n${" ".repeat(c.getFirstToken().getCol() - 1)}${line}`;
        }
      }
    }
    return `${out}\n${" ".repeat(tok.getCol() - 1)}`;
  }
  lead(node) {
    return this.breakAt(firstToken(node));
  }
  /** The spaces between two tokens on one row - the alignment the ABAP had. */
  gap(a, b, min = 1) {
    return a && b && a.getRow() === b.getRow() ? " ".repeat(Math.max(min, b.getCol() - a.getCol() - a.getStr().length)) : " ";
  }

  /** A comment, as JavaScript. `"!` is ABAP Doc, `"` and `*` are comments. A
   *  linter pragma keeps its reason and drops the rule, which JavaScript has
   *  no linter for; a pseudo-comment (`"#EC`) goes. */
  comment(c) {
    const raw = c.concatTokens();
    let body = raw.replace(/^\*/, "").replace(/^"!?/, "");
    if (/^#EC\b/i.test(body)) return null;
    const pragma = /^\s*abap2ui5lint-(?:disable|enable)\S*\s+\S+(?:\s+--\s*(.*))?$/.exec(body);
    if (pragma) return pragma[1] ? `// ${lineText(pragma[1])}` : null;
    body = lineText(body).replace(/\s+$/, "");
    return body.trim() ? `//${body.startsWith(" ") ? "" : " "}${body}` : "//";
  }

  // ---------------------------------------------------------------- module
  module() {
    const out = [];
    out.push(...this.header());
    const consts = this.constants();
    const fields = this.fields();
    const methods = this.methods();
    const names = ["defineApp", "t", "z2ui5_cl_ui5_view_builder", "z2ui5_if_client"].filter((n) => this.imports.has(n));
    out.push(this.options.format === "cjs"
      ? `const { ${names.join(", ")} } = require("@cap2ui5/cds-plugin");`
      : `import { ${names.join(", ")} } from "@cap2ui5/cds-plugin";`);
    out.push("");
    if (consts.length) out.push(...consts, "");
    for (const [name, lines] of Object.entries(HELPERS)) if (this.helpers.has(name)) out.push(...lines, "");
    out.push(`defineApp(${JSON.stringify(this.m.name.toUpperCase())}, class {`);
    if (fields.length) out.push("", ...fields);
    for (const meth of methods) out.push("", ...meth);
    out.push("});", "");
    return out.join("\n");
  }

  header() {
    const lines = [];
    let doc = false;
    const origin = this.options.origin ? `// @origin ${lineText(this.options.origin)}` : null;
    const cmts = this.m.header;
    const lastTag = cmts.map((c) => /^"\s*@\w+/.test(c.concatTokens())).lastIndexOf(true);
    for (const [i, c] of cmts.entries()) {
      const isDoc = c.concatTokens().startsWith('"!');
      if (isDoc && !doc && lines.length) lines.push("//");
      doc = isDoc;
      const line = this.comment(c);
      if (line !== null) lines.push(line);
      if (i === lastTag && origin) lines.push(origin);
    }
    if (lastTag < 0 && origin) lines.unshift(origin);
    return lines;
  }

  /** Module-level constants for the class's structure TYPES and its
   *  CONSTANTS - JavaScript has no type declarations, and a class body no
   *  place for either. */
  constants() {
    const out = [];
    for (const key of this.m.typeOrder) {
      const t = this.m.types.get(key);
      this.at.node = t.stmt;
      if (t.type.k !== "struct") continue;
      if (out.length) out.push("");
      out.push(...t.comments.map((c) => this.comment(c)).filter((l) => l !== null));
      out.push(`const ${t.name} = ${this.structLiteral(t.type, "field")};`);
    }
    for (const key of this.m.constOrder) {
      const c = this.m.constants.get(key);
      this.at.node = c.stmt;
      if (out.length) out.push("");
      out.push(...c.comments.map((x) => this.comment(x)).filter((l) => l !== null));
      out.push(`const ${c.name} = ${this.constValue(c.type, c.value, 0, c.stmt)};`);
    }
    return out;
  }

  constValue(type, value, indent, stmt) {
    if (type.k === "struct") {
      const pad = " ".repeat(indent + 2);
      const rows = type.fields.map((f) => `${pad}${f.name}:${" ".repeat(f.gap)}${this.constValue(f.type, f.value, indent + 2, f.stmt)},`);
      return `{\n${rows.join("\n")}\n${" ".repeat(indent)}}`;
    }
    if (!value) return this.initial(type, "plain", stmt);
    return this.literal(value, type);
  }

  literal(valueNode, type) {
    const E = A().Expressions;
    if (hasWord(valueNode, "initial")) return this.initial(type, "plain", valueNode);
    const c = valueNode.findDirectExpression(E.Constant) ?? valueNode.findDirectExpression(E.SimpleFieldChain) ??
      valueNode.findDirectExpression(E.FieldChain);
    if (!c) this.fail("a VALUE that is no literal", valueNode);
    if (kind(c) === "Constant") return literalJs(c, type, (msg) => this.fail(msg, c));
    const name = lc(text(c));
    if (name === "abap_true") return "true";
    if (name === "abap_false") return "false";
    this.fail(`VALUE ${text(c)} - only literals, abap_true and abap_false`, c);
  }

  /** A class field's initial value. Scalars the way defineApp( ) reads
   *  them, the ABAP types a plain JavaScript value cannot say as t.*. */
  initial(type, mode, node) {
    const field = mode === "field";
    switch (type.k) {
      case "string": return '""';
      case "int": return "0";
      case "bool": return "false";
      case "float": return field ? this.t("float()") : "0";
      case "packed": return field ? this.t(`packed(${type.length}, ${type.decimals})`) : "0";
      case "char": return field ? this.t(`char(${type.length})`) : '""';
      case "numc": return field ? this.t(`numc(${type.length})`) : JSON.stringify("0".repeat(type.length));
      case "date": return field ? this.t("date()") : '"00000000"';
      case "time": return field ? this.t("time()") : '"000000"';
      case "struct": return this.structRef(type, mode);
      case "table":
        if (type.sorted) this.fail(SORTED, node);
        if (!field) return "[]";
        if (type.row.k !== "struct") this.fail("a table of scalars cannot be a cap2UI5 field yet", node);
        return this.t(`table(${this.structRef(type.row, "field")})`);
      case "ref": if (!field) return "null";
      // falls through
      default:
        this.fail(`a ${type.k === "ref" ? `REF TO ${type.to}` : type.name || type.k} ${field ? "field" : "value"} is not supported`, node);
    }
  }
  t(expr) {
    this.imports.add("t");
    return `t.${expr}`;
  }
  /** A structure: the module constant of this class's own named type, or the
   *  literal of any other. A local variable gets a copy, never the constant -
   *  and a literal where the constant holds a field's t.*( ), which only a
   *  class field reads. */
  structRef(type, mode) {
    if (this.ownConstant(type, mode)) return mode === "field" ? type.name : this.copyExpr(type.name, type);
    return this.structLiteral(type, mode);
  }
  /** A copy of a structure or table as ABAP's `=` makes one: all the way
   *  down, so that a write to the copy never reaches the original - in
   *  JavaScript `=` shares the object, and a nested structure spread only
   *  one level deep would still be the module constant's own. Null where the
   *  type is not known all the way down. */
  copyExpr(js, type, depth = 0) {
    if (!type) return null;
    if (SCALAR.has(type.k)) return js;
    if (type.k === "struct") {
      let deep = "";
      for (const f of type.fields) {
        if (SCALAR.has(f.type.k)) continue;
        const inner = this.copyExpr(`${js}.${f.name}`, f.type, depth);
        if (inner === null) return null;
        deep += `, ${f.name}: ${inner}`;
      }
      return `{ ...${js}${deep} }`;
    }
    if (type.k === "table" || type.k === "range") {
      const row = type.k === "range" ? { k: "struct", fields: [] } : type.row;
      if (SCALAR.has(row?.k)) return `[...${js}]`;
      const r = depth ? `r${depth}` : "r";
      const inner = this.copyExpr(r, row, depth + 1);
      return inner === null ? null : `${js}.map((${r}) => (${inner}))`;
    }
    return null;
  }
  ownConstant(type, mode) {
    const own = type.owner === this.m && type.name && this.m.types.get(lc(type.name))?.type === type;
    const plain = (t) => ["string", "int", "bool"].includes(t.k) || (t.k === "struct" && t.fields.every((f) => plain(f.type)));
    return own && (mode === "field" || plain(type));
  }
  /** `{`, a line per component, `}` - from column 0; whoever places it
   *  indents the lines after the first. */
  structLiteral(type, mode) {
    const rows = [];
    for (let i = 0; i < type.fields.length; i++) {
      const f = type.fields[i];
      // INCLUDE TYPE of an own type: its constant, spread - the ABAP names it too
      if (f.include && this.ownConstant(f.include, mode)) {
        const copy = mode === "field" ? f.include.name : this.copyExpr(f.include.name, f.include);
        rows.push(`  ...${copy === `{ ...${f.include.name} }` ? f.include.name : copy},`);
        while (type.fields[i + 1]?.include === f.include) i++;
        continue;
      }
      rows.push(...(f.comments ?? []).map((c) => this.comment(c)).filter((l) => l !== null).map((l) => `  ${l}`));
      const value = f.value ? this.literal(f.value, f.type) : this.initial(f.type, mode, f.stmt);
      rows.push(`  ${f.name}:${" ".repeat(f.gap ?? 1)}${value.replace(/\n/g, "\n  ")},`);
    }
    return `{\n${rows.join("\n")}\n}`;
  }

  fields() {
    const out = [];
    let section = null;
    let lastRow = 0;
    for (const a of this.m.attributes) {
      this.at.node = a.stmt;
      if (a.type.k === "ref" && a.type.to === "z2ui5_if_client") continue;   // assigned in main( ), see lib/app/before.js
      if (a.isStatic) this.fail("CLASS-DATA is not supported", a.stmt);
      const row = a.stmt.getFirstToken().getRow();
      if (section !== null && (section !== a.section || row - lastRow > 1)) out.push("");
      section = a.section;
      lastRow = a.stmt.getLastToken().getRow();
      for (const c of a.comments) {
        const line = this.comment(c);
        if (line !== null) out.push(`  ${line}`);
      }
      const value = a.value ? this.fieldValue(a) : this.initial(a.type, "field", a.stmt);
      // another class's structure is written out - the note says which it is
      const typeNote = a.type.k === "struct" && a.type.owner !== this.m
        ? `      // ${a.type.owner?.name ? `${a.type.owner.name}=>` : ""}${a.type.name}` : "";
      const [first, ...rest] = `  ${a.name}${" ".repeat(a.gap)}= ${value.replace(/\n/g, "\n  ")};`.split("\n");
      out.push(first + typeNote, ...rest);
    }
    return out;
  }

  /** DATA … VALUE: a value of the declared type. A plain number or string
   *  would make defineApp( ) derive F or STRING from it, so a TYPE p, c, n,
   *  d, t or f field is its t.*( ) set to the value. */
  fieldValue(a) {
    const value = this.literal(a.value, a.type);
    if (!["packed", "char", "numc", "date", "time", "float"].includes(a.type.k) || hasWord(a.value, "initial")) return value;
    return `${this.initial(a.type, "field", a.stmt)}.set(${value})`;
  }

  methods() {
    const defs = this.m.methods;
    return this.m.impls.map((impl) => {
      this.at.node = impl.start;
      const name = lc(impl.name);
      if (name.includes("~") && name !== "z2ui5_if_app~main") this.fail(`${impl.name}: only z2ui5_if_app~main is supported`, impl.start);
      const def = name === "z2ui5_if_app~main"
        ? { name: "main", importing: [{ name: "client", type: { k: "ref", to: "z2ui5_if_client" } }], out: [], returning: null }
        : defs.get(name);
      if (!def) this.fail(`METHOD ${impl.name} has no definition`, impl.start);
      // z2ui5_if_app~main is `main` in JavaScript: a method of that name would replace it
      if (name === "main") this.fail("a method named main is not supported - z2ui5_if_app~main is main( ) in JavaScript; rename it", impl.start);
      if (def.out.length) this.fail(`${def.name}: EXPORTING and CHANGING parameters have no JavaScript counterpart - use RETURNING`, def.stmt);
      return new MethodGen(this, impl, def).lines();
    });
  }
}

// ------------------------------------------------------------ one method
class MethodGen {
  constructor(g, impl, def) {
    this.g = g;
    this.m = g.m;
    this.impl = impl;
    this.def = def;
    this.locals = new Map();          // lc name -> { name, type, js }
    for (const p of def.importing) this.locals.set(lc(p.name), { name: p.name, js: jsName(p.name), type: p.type });
    if (def.returning) this.locals.set(lc(def.returning.name), { name: def.returning.name, js: jsName(def.returning.name), type: def.returning.type });
    this.hoisted = new Set();          // declared on top of the method
    this.outside = new Set();          // … and read where their declaration may not have run
    this.reassigned = new Set();
    this.componentWrites = new Set();  // locals a component of which is written: `ls-a = 1.`
    this.caseTypes = [];               // the types of the open CASEs' operands
  }

  fail(msg, node) { this.g.fail(msg, node); }

  lines() {
    const g = this.g;
    const col = this.impl.start.getFirstToken().getCol() - 1;
    const pad = " ".repeat(col);
    const inner = " ".repeat(col + 2);
    const out = [];
    for (const c of this.def.comments ?? []) {
      const line = g.comment(c);
      if (line !== null) out.push(pad + line);
    }
    for (const c of this.impl.comments) {
      const line = g.comment(c);
      if (line !== null) out.push(pad + line);
    }
    out.push(`${pad}${this.signature()} {`);
    this.scan();
    const top = out.length;
    this.body(out);
    if (this.awaits) out[top - 1] = `${pad}async ${this.signature()} {`;
    // the declarations on top come last: a local's type is known once its
    // statement is translated
    const decls = [];
    const indent = (value) => value.replace(/\n/g, `\n${inner}`);
    if (this.def.returning) {
      const r = this.def.returning;
      decls.push(`${inner}let ${jsName(r.name)} = ${indent(this.g.initial(r.type, "plain", this.def.stmt))};`);
    }
    // IMPORTING VALUE( ) is the method's own copy in ABAP: a write to a
    // structure or table passed so must not reach the caller's variable
    for (const p of this.def.importing) {
      if (!p.byValue || !["struct", "table", "range"].includes(p.type?.k)) continue;
      let copy = null;
      try { copy = this.g.copyExpr(jsName(p.name), p.type); } catch (e) { if (!(e instanceof Abap2jsError)) throw e; }
      if (copy === null) {
        if (this.componentWrites.has(lc(p.name)) || this.reassigned.has(lc(p.name))) {
          this.fail(`IMPORTING VALUE(${p.name}) of a type this translation cannot copy, and a write to it`, this.def.stmt);
        }
        continue;
      }
      decls.push(`${inner}${jsName(p.name)} = ${indent(copy)};`);
    }
    for (const name of this.hoisted) {
      const local = this.locals.get(name);
      const start = this.outside.has(name) ? this.startValue(local) : "";
      decls.push(`${inner}let ${local?.js ?? jsName(name)}${start ? ` = ${indent(start)}` : ""};`);
    }
    out.splice(top, 0, ...decls);
    if (this.def.returning) out.push(`${inner}return ${jsName(this.def.returning.name)};`);
    out.push(`${pad}}`);
    return out;
  }

  /** What a local declared on top starts with. ABAP creates every local on
   *  entering the method - with its DATA's VALUE, else its type's initial
   *  value - so that is what a read finds where the declaration did not run
   *  (`IF … DATA(x) = 1. ENDIF.` and x after it). Nothing when the type is
   *  not known here. */
  startValue(local) {
    if (!local) return "";
    if (local.start !== undefined) return local.start;
    if (!local.type || local.type.k === "unknown") return "";
    try {
      return this.g.initial(local.type, "plain", this.def.stmt);
    } catch (e) {
      if (e instanceof Abap2jsError) return "";
      throw e;
    }
  }

  signature() {
    const ps = this.def.importing;
    const E = A().Expressions;
    const dflt = (p) => {
      if (p.default) {
        const v = p.default.findFirstExpression(E.Constant) ?? p.default.findFirstExpression(E.FieldChain);
        if (!v) this.fail("this DEFAULT is not supported", p.default);
        return ` = ${kind(v) === "Constant" ? literalJs(v, p.type, (msg) => this.fail(msg, v)) : this.fieldChain(v).js}`;
      }
      return p.optional ? ` = ${this.g.initial(p.type, "plain", this.def.stmt)}` : "";
    };
    if (!ps.length) return `${this.def.name}()`;
    if (ps.length === 1) return `${this.def.name}(${jsName(ps[0].name)}${dflt(ps[0])})`;
    const names = ps.map((p) => (RESERVED.has(lc(p.name)) ? `${p.name}: ${jsName(p.name)}` : p.name) + dflt(p));
    return `${this.def.name}({ ${names.join(", ")} } = {})`;
  }

  /** Before emitting: which locals are assigned twice (let, not const), and
   *  which are used outside the block they are declared in - ABAP scopes a
   *  local to the method, JavaScript to the block, so those are declared at
   *  the top of the method instead. So is what a WHEN declares right in it:
   *  a case clause is no block, its `let` would belong to the whole switch. */
  scan() {
    const E = A().Expressions;
    const blocks = [{ id: 0, kind: "method" }];
    let next = 1;
    const declared = new Map();         // name -> block path at the declaration
    const open = (k) => blocks.push({ id: next++, kind: k });
    for (const s of this.impl.body) {
      const k = kind(s);
      if (k === "EndCase") {
        if (blocks.at(-1).kind === "when") blocks.pop();
        blocks.pop();
        continue;
      }
      if (["EndIf", "EndDo", "EndLoop", "EndWhile"].includes(k)) { blocks.pop(); continue; }
      if (k === "ElseIf" || k === "Else") { blocks.pop(); open("if"); }
      if (k === "When" || k === "WhenOthers") {
        if (blocks.at(-1).kind === "when") blocks.pop();
        open("when");
      }
      const path = blocks.map((b) => b.id).join("/");
      for (const f of s.findAllExpressions(E.Field)) {
        const name = lc(text(f));
        const d = declared.get(name);
        if (d !== undefined && !(path === d || path.startsWith(d + "/"))) {
          this.hoisted.add(name);
          this.outside.add(name);
        }
      }
      // a LOOP's INTO DATA( ) lives in the loop's block in JavaScript (for…of),
      // so a use after ENDLOOP - legal in ABAP, the last row - declares it on top
      const at = k === "Loop" ? `${path}/${next}` : path;
      const inWhen = k !== "Loop" && blocks.at(-1).kind === "when";
      for (const inline of s.findAllExpressions(E.InlineData)) {
        const name = lc(text(inline.findFirstExpression(E.Field)));
        declared.set(name, at);
        if (inWhen) this.hoisted.add(name);
      }
      if (k === "Data") {
        const name = lc(text(s.findFirstExpression(E.DefinitionName)));
        declared.set(name, path);
        if (inWhen) this.hoisted.add(name);
        // DATA is no statement that runs: ABAP creates the variable once, on
        // entering the method, and the next iteration does not set it back
        if (blocks.some((b) => b.kind === "loop")) {
          this.fail("DATA inside DO / LOOP / WHILE keeps its value from one iteration to the next in ABAP - " +
            "not supported, declare it before the loop", s);
        }
      }
      if (k === "Move" || k === "DeleteInternal") {
        const target = s.findDirectExpression(E.Target);
        if (target && !target.findDirectExpression(E.InlineData) && target.getChildren().length === 1) {
          this.reassigned.add(lc(text(target)));
        }
      }
      // LOOP AT … INTO a variable declared earlier writes it on every row
      if (k === "Loop") {
        const into = s.findDirectExpression(E.LoopTarget);
        const target = into?.findFirstExpression(E.Target);
        if (target && !target.findFirstExpression(E.InlineData)) this.reassigned.add(lc(text(target)));
      }
      const written = s.findDirectExpression(E.Target) ?? s.findDirectExpression(E.SimpleTarget);
      if (written && written.getChildren().length > 1) this.componentWrites.add(lc(text(written.getChildren()[0])));
      if (k === "If") open("block");
      if (["Do", "Loop", "While"].includes(k)) open("loop");
      if (k === "Case") open("case");
    }
  }

  // ------------------------------------------------------------- statements
  body(out) {
    const g = this.g;
    let lastRow = this.impl.start.getLastToken().getRow();
    const cases = [];                  // open CASEs: { bodyCol, hasBody, whenLine, loops }
    this.indexLoops = [];
    this.tableLoops = [];
    let loops = 0;                     // open DO / LOOP / WHILE
    const push = (line) => out.push(line);
    // abaplint lists a comment that stands INSIDE a statement - between the
    // calls of a view chain - before that statement: the statement places it,
    // at its row (breakAt)
    const statements = this.impl.body;
    const inside = new Set(statements.filter((s, i) => {
      if (kind(s) !== "Comment") return false;
      const next = statements.slice(i + 1).find((x) => kind(x) !== "Comment");
      const r = s.getFirstToken().getRow();
      return next && next.getFirstToken().getRow() < r && r < next.getLastToken().getRow();
    }));
    const consumed = new Set();
    for (const s of statements) {
      if (consumed.has(s)) continue;
      const k = kind(s);
      const tok = s.getFirstToken();
      const row = tok.getRow();
      if (k === "Comment") {
        if (g.emittedComments.has(s) || inside.has(s)) continue;
        if (row === lastRow && out.length) {           // a comment behind code on the same row
          const line = g.comment(s);
          if (line !== null) out[out.length - 1] += `  ${line}`;
          g.emittedComments.add(s);
          continue;
        }
      }
      for (let r = lastRow + 1; r < row; r++) if (!g.comments.has(r)) push("");
      if (k === "Comment") {
        g.emittedComments.add(s);
        const line = g.comment(s);
        if (line !== null) push(" ".repeat(tok.getCol() - 1) + line);
        lastRow = row;
        continue;
      }
      const col = tok.getCol() - 1;
      g.at.node = s;
      if ((k === "When" || k === "WhenOthers" || k === "EndCase") && cases.length) {
        const c = cases.at(-1);
        if (c.hasBody && !c.ended) {
          const blanks = [];
          while (out.length && out.at(-1) === "") blanks.push(out.pop());
          push(`${" ".repeat(c.bodyCol)}break;`);
          out.push(...blanks);
        } else if (!c.hasBody && c.whenLine !== undefined && k !== "EndCase") {
          // an empty WHEN does nothing - in a switch it would run into the next case.
          // In front of a comment behind the WHEN: appended, it was part of the comment
          const line = out[c.whenLine];
          out[c.whenLine] = `${line.slice(0, c.whenEnd)} break;${line.slice(c.whenEnd)}`;
        }
        c.hasBody = false;
        c.ended = false;
        c.whenLine = undefined;
      }
      g.used.add(tok);
      if (k === "Exit" && loops && cases.length && cases.at(-1).loops === loops) {
        // ABAP's EXIT inside a CASE inside a loop leaves the LOOP; JavaScript's
        // break would only leave the switch
        this.fail("EXIT inside a CASE inside a loop is not supported", s);
      }
      if (k === "Continue" && !loops) this.fail("CONTINUE outside a loop is not supported", s);
      // EXIT outside a loop leaves the method, as RETURN does
      const update = k === "Loop" && this.updateRows(s,statements,consumed);
      const js = update || (k === "Exit" && !loops ? this.statement(s, "Return") : this.statement(s));
      const lines = js.split("\n");
      push(" ".repeat(col) + lines[0]);
      out.push(...lines.slice(1));
      // what the enclosing WHEN has, for the break before the next WHEN
      const mark = (c) => {
        if (!c) return;
        if (!c.hasBody) c.bodyCol = col;
        c.hasBody = true;
        c.ended = js.startsWith("return");
      };
      if (k === "Case") { mark(cases.at(-1)); cases.push({ bodyCol: col + 2, hasBody: false, loops }); }
      else if (k === "EndCase") { cases.pop(); mark(cases.at(-1)); }
      else if (k === "When") Object.assign(cases.at(-1), { whenLine: out.length - 1, whenEnd: out.at(-1).length });
      else if (k !== "WhenOthers") mark(cases.at(-1));
      if (k === "EndLoop") this.tableLoops.pop();
      if (k === "Do" || k === "While") this.indexLoops.push(k);
      if (k === "EndDo" || k === "EndWhile") this.indexLoops.pop();
      if (!update && ["Do", "Loop", "While"].includes(k)) loops++;
      if (["EndDo", "EndLoop", "EndWhile"].includes(k)) loops--;
      lastRow = s.getLastToken().getRow();
      // comments inside the statement that no line break carried
      for (const [r, c] of g.comments) {
        if (r > row && r < lastRow && !g.emittedComments.has(c)) {
          g.emittedComments.add(c);
          const line = g.comment(c);
          if (line !== null) push(" ".repeat(c.getFirstToken().getCol() - 1) + line);
        }
      }
    }
    for (let r = lastRow + 1; r < this.impl.end.getFirstToken().getRow(); r++) if (!g.comments.has(r)) out.push("");
  }

  statement(s, as) {
    const E = A().Expressions;
    const k = as ?? kind(s);
    switch (k) {
      case "Move": return this.move(s);
      case "Call": return `${this.callChain(s.getChildren().find((c) => !isToken(c)))};`;
      case "Data": {
        const decl = declaration(this.m, s);
        let start = decl.value ? this.g.literal(decl.value, decl.type) : this.g.initial(decl.type, "plain", s);
        // VALUE 'ABCDEF' of a TYPE c LENGTH 3 is 'ABC', VALUE 42 of a TYPE n LENGTH 5 is '00042'
        if (decl.value && !hasWord(decl.value, "initial") && ["char", "numc"].includes(decl.type.k)) {
          const n = decl.type.length;
          const number = /^-?\d+$/.test(start);
          if (number && decl.type.k === "char") this.fail("a number as the VALUE of a TYPE c is not supported - ABAP right-aligns it", s);
          const v = number ? String(Math.abs(Number(start))) : JSON.parse(start);
          if (decl.type.k === "numc" && !/^\d*$/.test(v.trim())) this.fail(`VALUE ${start} of a TYPE n - ABAP keeps only its digits`, s);
          start = jsString(decl.type.k === "char" ? v.slice(0, n).replace(/ +$/, "") : v.trim().padStart(n, "0").slice(-n));
        }
        this.locals.set(lc(decl.name), { name: decl.name, js: jsName(decl.name), type: decl.type, start });
        const value = start.replace(/\n/g, `\n${" ".repeat(s.getFirstToken().getCol() - 1)}`);
        if (this.hoisted.has(lc(decl.name))) return `${jsName(decl.name)} = ${value};`;
        return `let ${jsName(decl.name)} = ${value};`;
      }
      case "If": return `if (${this.cond(s.findDirectExpression(E.Cond))}) {`;
      case "ElseIf": return `} else if (${this.cond(s.findDirectExpression(E.Cond))}) {`;
      case "Else": return "} else {";
      case "EndCase": this.caseTypes.pop(); return "}";
      case "EndIf": case "EndDo": case "EndLoop": case "EndWhile": return "}";
      case "Case": {
        const subject = s.findDirectExpression(E.Source);
        const type = this.typeOfSource(subject);
        if (["struct", "table", "range"].includes(type.k)) this.fail("CASE on a structure or table is not supported", s);
        this.caseTypes.push(type);
        return `switch (${this.source(subject)}) {`;
      }
      case "When": {
        // a WHEN value is compared as a value of the CASE's type: WHEN 'X' on an abap_bool.
        // A number and a text are compared as numbers, as `=` compares them
        const values = [...children(s, "Source"), ...children(s, "Or").map((o) => o.findDirectExpression(E.Source))];
        const subject = this.caseTypes.at(-1);
        return values.map((v) => {
          const vt = this.typeOfSource(v);
          if (TEXT.has(subject?.k) && NUMERIC.has(vt.k)) {
            this.fail("a number in a WHEN of a CASE on a text is not supported - ABAP compares the text as a number", v);
          }
          if (NUMERIC.has(subject?.k) && TEXT.has(vt.k) && !isLiteral(v)) return `case Number(${this.source(v)}):`;
          return `case ${this.source(v, subject)}:`;
        }).join(" ");
      }
      case "WhenOthers": return "default:";
      case "Do": {
        const times = s.findDirectExpression(E.Source);
        if (hasWord(s, "varying")) this.fail("DO ... VARYING is not supported", s);
        if (!times) return "for (let sy_index = 1; ; sy_index++) {";
        // ABAP reads the count once, when the loop starts
        const count = this.source(times);
        if (/^\d+$/.test(count)) return `for (let sy_index = 1; sy_index <= ${count}; sy_index++) {`;
        return `for (let sy_index = 1, sy_times = ${count}; sy_index <= sy_times; sy_index++) {`;
      }
      case "While": return `while (${this.cond(s.findDirectExpression(E.Cond))}) {`;
      case "Sort": {
        const match = /^sort (\w+) by (\w+)(?: (ascending|descending))?\s*\.$/i.exec(text(s));
        if (!match) this.fail("Use SORT table BY integer_component [ASCENDING|DESCENDING]", s);
        const t = this.ident(match[1], s, true);
        const f = t.type?.row?.fields?.find(x => lc(x.name) === lc(match[2]));
        if (t.type?.sorted || f?.type.k !== "int") this.fail("SORT needs a standard table and an integer component", s);
        const [a,b] = lc(match[3] || "") === "descending" ? ["b","a"] : ["a","b"];
        const sort = `sort((a, b) => ${a}.${f.name} - ${b}.${f.name})`;
        return t.attribute ? `${t.js} = [...${t.js}].${sort};` : `${t.js}.${sort};`;
      }
      case "Loop": return this.loop(s);
      case "Return": return this.def.returning ? `return ${jsName(this.def.returning.name)};` : "return;";
      case "Exit": return "break;";
      case "Continue": return "continue;";
      case "Split": {
        const match = /^split (\w+) at cl_abap_char_utilities=>(newline|horizontal_tab) into table data\((\w+)\)\s*\.$/i.exec(text(s));
        if (!match) this.fail("SPLIT needs a string, newline or horizontal_tab and INTO TABLE DATA(result)", s);
        const source = this.ident(match[1],s);
        const name = lc(match[3]), js = jsName(name);
        if (source.type?.k !== "string" || this.hoisted.has(name)) this.fail("SPLIT needs a string and inline target",s);
        this.locals.set(name,{name,js,type:{k:"table",row:{k:"string"}}});
        const sep = lc(match[2]) === "newline" ? "\n" : "\t";
        return `let ${js} = ${source.js}.split(${JSON.stringify(sep)}); if (${js}.at(-1) === "") ${js}.pop();`;
      }
      case "DeleteInternal": {
        const E = A().Expressions;
        const where = s.findDirectExpression(E.ComponentCond);
        const target = s.findDirectExpression(E.Target);
        if (!where || !target || s.getChildren().filter(isToken).map(text).join(" ").toLowerCase() !== "delete where .")
          this.fail("Only DELETE itab WHERE is supported", s);
        const t = this.target(target);
        if (t.type?.k !== "table" || t.type.sorted || t.component) this.fail("DELETE requires a standard table", s);
        const cond = this.componentCond(where, "_where_row", t.type.row);
        return `${t.js} = ${t.js}.filter((_where_row) => !(${cond}));`;
      }
      case "InsertInternal": case "Append": return this.insert(s);
      default:
        this.fail(`${k} is not supported yet`, s);
    }
  }

  move(s) {
    const E = A().Expressions;
    const targets = s.getChildren().filter((c) => !isToken(c) && kind(c) === "Target");
    if (targets.length !== 1) this.fail("a chained assignment is not supported", s);
    const target = targets[0];
    if (s.getChildren().some((c) => isToken(c) && text(c) === "?=")) {
      this.fail("?= (a down cast) is not supported - an app's own objects are not translated", s);
    }
    const kids = s.getChildren();
    const at = kids.findIndex((c) => isToken(c) && /^([+\-*/]|&&)?=$/.test(text(c)));
    if (at < 0) this.fail("this assignment is not supported", s);
    // abaplint reads `a += 1` as the two tokens + and = ( *= /= &&= as one)
    const split = text(kids[at]) === "=" && isToken(kids[at - 1]) && ["+", "-"].includes(text(kids[at - 1]));
    const opTok = (split ? kids[at - 1] : kids[at]).get();
    const opText = split ? `${text(kids[at - 1])}=` : text(kids[at]);
    const source = s.findDirectExpression(E.Source);
    const gap = this.g.gap(target.getLastToken(), opTok);
    const jsOp = opText === "&&=" ? "+=" : opText;
    // ABAP rounds an integer quotient and raises on zero; JavaScript does neither
    if (jsOp === "/=") this.fail("/= is not supported - ABAP rounds an integer quotient and raises on zero", s);
    const inline = target.findDirectExpression(E.InlineData);
    if (inline) {
      const name = lc(text(inline.findFirstExpression(E.Field)));
      const type = this.charLiteralType(source) ?? this.typeOfSource(source);
      if (type.k === "packed" && source.getChildren().some((c) => !isToken(c) && kind(c) === "ArithOperator")) {
        this.fail("DATA( ) = arithmetic on a TYPE p is not supported - the type ABAP gives it is its calculation type's, not a JavaScript number", s);
      }
      this.locals.set(name, { name, js: jsName(name), type });
      const value = this.source(source, type, true);
      if (this.hoisted.has(name)) return `${jsName(name)}${gap}= ${value};`;
      return `${this.reassigned.has(name) ? "let" : "const"} ${jsName(name)}${gap}= ${value};`;
    }
    const t = this.target(target);
    // &&= appended past a TYPE c or n's length, where ABAP cuts it
    if (opText === "&&=" && ["char", "numc"].includes(t.type?.k)) {
      this.fail(`&&= on a TYPE ${t.type.k === "char" ? "c" : "n"} is not supported - ABAP cuts the result to its length; ` +
        "write x = x && …", s);
    }
    // an attribute's write is a copy already (lib/app/proxy.js)
    let value = this.source(source, t.type, !t.attribute);
    if (jsOp === "=") {
      // a local takes the value as ABAP's MOVE converts it; an attribute is a
      // box of its type, which converts it itself (lib/app/types.js)
      if (!t.attribute) value = this.stored(t.type, source, value, s);
    } else if (opText !== "&&=") {
      // += -= *= are arithmetic: on a number, with the number in a text
      if (TEXT.has(t.type?.k) || ["bool", "date", "time"].includes(t.type?.k)) {
        this.fail(`${opText} on a TYPE ${t.type.k === "bool" ? "abap_bool" : t.type.k} is not supported - ABAP converts it to a number and back`, s);
      }
      const literal = source.getChildren().length === 1 && kind(source.getChildren()[0]) === "Constant";
      if (!literal) value = this.operandAs("arith", this.typeOfSource(source), value, source);
      if (t.type?.k === "int" && ["packed", "float"].includes(this.typeOfSource(source).k)) {
        this.fail(`${opText} of a TYPE p or f on an integer is not supported - ABAP rounds the result`, s);
      }
      // a text is a decimal number in ABAP's calculation, rounded into the
      // integer: `i *= '1.5'` is 8 for 5 - the literal was rounded to 2 first
      if (t.type?.k === "int" && ["string", "char"].includes(this.typeOfSource(source).k) && !t.attribute && !t.component) {
        const number = literal ? this.source(source, { k: "float" }) : value;
        this.g.helpers.add("roundP");
        return `${t.js}${gap}= _roundP(${t.js} ${jsOp[0]} ${wrapJs(number)}, 0);`;
      }
      // a TYPE p local is a JavaScript number: 0.1 + 0.2 is kept to the decimals
      if (t.type?.k === "packed" && !t.attribute && !t.component && opText !== "&&=") {
        if (jsOp === "*=") this.fail(`*= on a TYPE p is not supported - ABAP rounds it to the decimals of the target`, s);
        this.g.helpers.add("roundP");
        return `${t.js}${gap}= _roundP(${t.js} ${jsOp[0]} ${wrapJs(value)}, ${t.type.decimals});`;
      }
    }
    if (t.component) {
      // a read of a structure attribute is a copy - so the whole structure is written again
      if (jsOp !== "=") this.fail(`${opText} on a component of an attribute is not supported`, s);
      return `${t.js}${gap}= ${t.component(value)};`;
    }
    return `${t.js}${gap}${jsOp} ${value};`;
  }

  /** A value moved into a local of `type`, converted as ABAP's MOVE converts
   *  it - what JavaScript's `=` does not do. Where the conversion is not one
   *  a short expression gets right, refused. */
  stored(type, src, js, node) {
    const st = this.typeOfSource(src);
    const literal = src.getChildren().length === 1 && kind(src.getChildren()[0]) === "Constant";
    const quoted = /^"(?:[^"\\]|\\.)*"$/.test(js);
    const refuse = (why) => this.fail(`a ${st.k === "unknown" ? "value of a type this translation cannot see" : `TYPE ${st.k}`} ` +
      `moved into a TYPE ${type.k}${type.length ? ` LENGTH ${type.length}` : ""} is not supported - ${why}`, node);
    switch (type?.k) {
      case "string":
        if (st.k === "int" && !literal) return `String(${js})`;          // as CONV string( ) - README
        if (st.k === "packed" && isArith(src)) refuse(CALCULATED);
        if (st.k === "packed") return `${wrapJs(js)}.toFixed(${st.decimals})`;
        if (st.k === "float") refuse("ABAP formats it otherwise");
        return js;
      case "char": {
        const fit = (v) => v.slice(0, type.length).replace(/ +$/, "");
        if (quoted) return jsString(fit(JSON.parse(js)));
        if (st.k === "bool") return js;                                  // "X" or "", source( ) made it
        if (!TEXT.has(st.k) && !["date", "time"].includes(st.k)) refuse("ABAP right-aligns a number and cuts the rest");
        return `${wrapJs(js)}.slice(0, ${type.length}).replace(/ +$/, "")`;
      }
      case "numc": {
        const n = type.length;
        if (literal && /^-?\d+$/.test(js)) return jsString(String(Math.abs(Number(js))).padStart(n, "0").slice(-n));
        if (quoted) {
          const v = JSON.parse(js);
          if (!/^\d*$/.test(v.trim())) refuse("ABAP keeps only its digits");
          return jsString(v.trim().padStart(n, "0").slice(-n));
        }
        if (st.k === "numc" && st.length === n) return js;
        if (st.k === "int") return `String(Math.abs(${js})).padStart(${n}, "0").slice(-${n})`;
        refuse("ABAP keeps only its digits, right-aligned");
        break;
      }
      case "int":
        if (st.k === "numc") return `Number(${js})`;
        // a text in the calculation makes it a decimal number, which ABAP rounds into the integer
        if (st.text) {
          this.g.helpers.add("roundP");
          return `_roundP(${js}, 0)`;
        }
        if (!literal && (["packed", "float"].includes(st.k) || TEXT.has(st.k))) refuse("ABAP rounds it to an integer");
        if (["date", "time"].includes(st.k)) refuse("ABAP counts days or seconds");
        return js;
      case "packed":
        if (!literal && (st.k === "float" || TEXT.has(st.k) || (st.k === "packed" && st.decimals > type.decimals) ||
          this.hasOp(src, ["*", "**"]))) {
          refuse("ABAP rounds it to the decimals of the target");
        }
        if (["date", "time"].includes(st.k)) refuse("ABAP counts days or seconds");
        if (!literal && isArith(src)) {
          this.g.helpers.add("roundP");
          return `_roundP(${js}, ${type.decimals})`;
        }
        return js;
      case "float":
        // the number in a text - kept as the text, `f + 1` appended
        if (["date", "time"].includes(st.k)) refuse("ABAP counts days or seconds");
        return TEXT.has(st.k) && !literal ? `Number(${js})` : js;
      case "date": case "time":
        if (NUMERIC.has(st.k)) refuse("ABAP counts days or seconds");
        return js;
      case "bool":
        // an abap_bool local is true / false here; a text or number moved in
        // would keep its value, and `= abap_true` would never hold
        if (st.k === "bool" || literal) return js;
        refuse("ABAP keeps the value, and only 'X' is abap_true");
        break;
      default:
        return js;
    }
  }

  target(node) {
    const parts = node.getChildren();
    const first = parts[0];
    if (isToken(first) || kind(first) !== "TargetField") this.fail(`the target ${text(node)} is not supported`, node);
    let name = lc(text(first));
    let i = 1;
    let base;
    if (name === "me" && parts[1] && text(parts[1]) === "->") {
      name = lc(text(parts[2]));
      i = 3;
      base = this.attribute(name, node, true);
    } else {
      base = this.ident(name, node, true);
    }
    const comps = [];
    for (; i < parts.length; i++) {
      const p = parts[i];
      if (isToken(p) && text(p) === "-") continue;
      if (!isToken(p) && kind(p) === "ComponentName") comps.push(text(p));
      else this.fail(`the target ${text(node)} is not supported`, node);
    }
    let type = base.type;
    for (const c of comps) type = this.component(type, c, node);
    if (!comps.length) return { js: base.js, type, attribute: !!base.attribute };
    if (base.attribute) {
      const spread = (js, rest, value) => rest.length === 0 ? value
        : `{ ...${js}, ${rest[0]}: ${spread(`${js}.${rest[0]}`, rest.slice(1), value)} }`;
      return { js: base.js, type, attribute: true, component: (value) => spread(base.js, comps, value) };
    }
    return { js: `${base.js}.${comps.join(".")}`, type };
  }

  component(type, name, node) {
    if (type?.k === "struct") {
      const f = type.fields.find((x) => lc(x.name) === lc(name));
      if (f) return f.type;
    }
    return type?.k === "unknown" || !type ? { k: "unknown", name } : { k: "unknown", name };
  }

  /** A name in a method: `me`, a parameter or local, an attribute, a
   *  constant of the class, or abap_true / abap_false. */
  ident(name, node, asTarget = false) {
    const key = lc(name);
    if (this.locals.has(key)) { const l = this.locals.get(key); return { js: l.js, type: l.type, local: true }; }
    if (this.m.attributes.some((a) => lc(a.name) === key)) return this.attribute(key, node, asTarget);
    if (!asTarget) {
      if (this.m.constants.has(key)) { const c = this.m.constants.get(key); return { js: c.name, type: c.type }; }
      if (key === "abap_true") return { js: "true", type: { k: "bool" } };
      if (key === "abap_false") return { js: "false", type: { k: "bool" } };
      if (key === "me") return { js: "this", type: { k: "ref", to: lc(this.m.name) } };
    }
    if (key === "sy") this.fail("sy- fields are not supported yet", node);
    this.fail(`${name} is no parameter, local, attribute or constant of this class`, node);
  }
  attribute(key, node) {
    const a = this.m.attributes.find((x) => lc(x.name) === key);
    if (!a) this.fail(`${key} is no attribute of this class`, node);
    return { js: `this.${a.name}`, type: a.type, attribute: a };
  }

  updateRows(s,statements,consumed) {
    const m=/^loop at (\w+) reference into data\((\w+)\)\s*\.$/i.exec(text(s));
    if (!m || this.hoisted.has(lc(m[2]))) return;
    const i=statements.indexOf(s);
    const move=statements[i+1],end=statements[i+2];
    if (!end || kind(end)!=="EndLoop" || kind(move)!=="Move") return;
    const set=/^(\w+)->(\w+) = (\w+)\s*\.$/i.exec(text(move));
    if (!set || lc(set[1])!==lc(m[2])) return;
    const t=this.ident(m[1],s,true), v=this.ident(set[3],move);
    const f=t.type?.row?.fields?.find(x=>lc(x.name)===lc(set[2]));
    if (!t.attribute || t.type.sorted || f?.type.k!=="bool" || v.type.k!=="bool" || v.js==="_item") return;
    consumed.add(move);consumed.add(end);
    return `${t.js} = ${t.js}.map(_item => ({ ..._item, ${f.name}: ${v.js} }));`;
  }

  loop(s) {
    const E = A().Expressions;
    const intoClause = s.findDirectExpression(E.LoopTarget);
    const target = intoClause && /^transporting no fields$/i.test(text(intoClause)) ? null : intoClause;
    if (target && (hasWord(target, "assigning") || hasWord(target, "reference") || target.findFirstExpression(E.FSTarget))) {
      this.fail("LOOP AT ... ASSIGNING / REFERENCE INTO writes through the row - not supported yet", s);
    }
    for (const w of ["from", "to", "group", "using", "step"]) if (hasWord(s, w)) this.fail(`LOOP AT ... ${w.toUpperCase()} is not supported yet`, s);
    // LOOP AT's table is a restricted source: a field chain, or a call
    const src = s.findDirectExpression(E.LoopSource);
    const inner = src?.findDirectExpression(E.SimpleSource2) ?? src;
    const operand = inner?.getChildren().find((c) => !isToken(c));
    if (!operand) this.fail("this LOOP AT is not supported yet", s);
    let tab = kind(operand) === "Source" ? this.source(operand) : this.operand(operand);
    let tabType = kind(operand) === "Source" ? this.typeOfSource(operand) : { k: "unknown" };
    let fromAttribute = false;
    if (kind(operand) === "FieldChain") {
      const used = new Set(this.g.used);
      try {
        ({ type: tabType, attribute: fromAttribute } = this.fieldChain(operand));
      } catch { /* the loop still translates */ } finally {
        this.g.used = used;             // a type question must not consume line breaks
      }
    }
    const where = s.findDirectExpression(E.ComponentCond);
    // Only expose the one-based index inside an unfiltered loop before
    // another statement can overwrite ABAP's system field.
    const first = this.impl.body.slice(this.impl.body.indexOf(s)+1).find(x=>kind(x)!=="Comment");
    const indexed = !where && first && kind(first)==="Move" && /sy-tabix/i.test(text(first));
    this.tableLoops.push(indexed ? first : null);
    let variable = "_row";
    let decl = "const";
    if (target) {
      const inline = target.findFirstExpression(E.InlineData);
      const name = lc(text((inline ?? target).findFirstExpression(E.Field) ?? target));
      // only a local is the loop's variable: an attribute was a name that is
      // not declared, me->mv a loop over `me`, ls-b replaced the whole of ls
      const into = target.findFirstExpression(E.Target);
      if (!inline && (!into || into.getChildren().length !== 1 || !this.locals.has(name))) {
        this.fail("LOOP AT … INTO an attribute or a component is not supported - loop INTO a local, and assign it", s);
      }
      if (inline) this.locals.set(name, { name, js: jsName(name), type: tabType.row ?? { k: "unknown" } });
      variable = jsName(name);
      // INTO is a copy of the row: a write to the row variable must not reach
      // the table - an attribute's table is read as a copy already
      if (this.componentWrites.has(name) && kind(operand) !== "MethodCallChain" && !fromAttribute) {
        const copy = tabType.k === "table" ? this.g.copyExpr(tab, tabType) : null;
        if (copy === null) this.fail("LOOP AT … INTO a row whose type this translation cannot see, and a write to it", s);
        tab = copy;
      }
      if (!inline || this.hoisted.has(name)) decl = "";
    }
    // where the condition's right side reads the INTO variable - as it stands
    // before the loop, in ABAP - the filter's row takes a name of its own
    let filter = "";
    if (where) {
      const cond = this.componentCond(where, "_where_row", tabType.row);
      const own = new RegExp(`(^|[^\\w$.])${variable.replace(/\$/g, "\\$")}(?![\\w$])`).test(cond);
      filter = own ? `.filter((_where_row) => ${cond})` : `.filter((${variable}) => ${cond.replace(/_where_row/g, variable)})`;
    }
    if (indexed) {
      if (!decl || !target || tabType.k!=="table") this.fail("SY-TABIX requires a standard table and an inline loop target",s);
      return `for (${decl} [_tabix, ${variable}] of ${tab}.entries()) {`;
    }
    return `for (${decl ? `${decl} ` : ""}${variable} of ${tab}${filter}) {`;
  }

  componentCond(node, row, rowType) {
    const E = A().Expressions;
    return node.getChildren().map((c) => {
      if (isToken(c)) {
        const w = lc(text(c));
        if (w === "and") return "&&";
        if (w === "or") return "||";
        this.fail(`${text(c)} in a WHERE condition is not supported yet`, c);
      }
      // abaplint puts a NOT in front of a comparison INTO it: `WHERE NOT id = 1`
      const not = hasWord(c, "not") ? "!" : "";
      if (kind(c) === "ComponentCompare") {
        const chain = c.findDirectExpression(E.ComponentChainSimple);
        const comp = lc(text(chain));
        const op = c.findDirectExpression(E.CompareOperator);
        if (!op && rowType?.k === "string" && /^table_line is initial$/i.test(text(c))) return `${row} === ""`;
        if (!op) this.fail("this WHERE condition is not supported yet", c);
        // table_line is the row itself, in a table of scalars
        const left = comp === "table_line" ? row : `${row}.${comp.replace(/-/g, ".")}`;
        let type = rowType;
        if (comp !== "table_line") for (const name of children(chain, "ComponentName")) type = this.component(type, text(name));
        const src = c.findDirectExpression(E.Source);
        // a number and a text: ABAP compares the numbers, as cond( ) does
        const st = this.typeOfSource(src);
        let expr;
        if (NUMERIC.has(type?.k) && TEXT.has(st.k) && !isLiteral(src)) expr = `${left} ${this.operator(op)} Number(${this.source(src)})`;
        else if (TEXT.has(type?.k) && NUMERIC.has(st.k)) expr = `Number(${left}) ${this.operator(op)} ${this.source(src)}`;
        else expr = `${left} ${this.operator(op)} ${this.source(src, type)}`;
        return not ? `!(${expr})` : expr;
      }
      if (kind(c) === "ComponentCondSub") return `${not}(${this.componentCond(c.findDirectExpression(E.ComponentCond), row, rowType)})`;
      this.fail("this WHERE condition is not supported yet", c);
    }).join(" ");
  }

  insert(s) {
    const E = A().Expressions;
    const prepend = kind(s) === "InsertInternal" && / INTO \w+ INDEX 1\s*\.$/i.test(text(s));
    if ((!prepend && hasWord(s,"index")) || ["assigning", "reference", "sorted"].some((w) => hasWord(s, w))) this.fail(`${kind(s)} ... INDEX / ASSIGNING / SORTED BY is not supported yet`, s);
    const targetNode = s.findDirectExpression(E.Target) ?? s.findDirectExpression(E.SimpleTarget);
    const sources = s.findDirectExpression(E.Source) ?? s.findDirectExpression(E.SimpleSource4);
    const lines = hasWord(s, "lines");
    const words = s.getChildren().filter(isToken).map((c) => lc(text(c)));
    // LINES OF … FROM / TO: the FROM's value was taken for the table, and TO ignored
    if (lines && (words.includes("from") || words.filter((w) => w === "to").length > (kind(s) === "Append" ? 1 : 0))) {
      this.fail(`${kind(s) === "Append" ? "APPEND" : "INSERT"} LINES OF … FROM / TO is not supported yet`, s);
    }
    // INSERT wa INTO itab - without TABLE - inserts before the current LOOP row in ABAP, not at the end
    if (!prepend && kind(s) !== "Append" && words.includes("into") && !words.includes("table")) {
      this.fail("INSERT … INTO itab without TABLE is not supported - it inserts before the row a LOOP is on; " +
        "use INSERT … INTO TABLE or APPEND", s);
    }
    const t = this.target(targetNode);
    if (t.type?.sorted) this.fail(SORTED, s);
    if (!sources && !hasWord(s, "initial")) this.fail(`this ${kind(s).toUpperCase()} is not supported yet`, s);
    if ((hasWord(s, "initial") || lines) && t.type?.k !== "table") this.fail(`${kind(s).toUpperCase()} into a table whose type this translation cannot see`, s);
    // APPEND INITIAL LINE: a row of the table's type, initial
    let v = sources ? this.source(sources, lines ? t.type : t.type?.row, !t.attribute) : this.g.initial(t.type.row, "plain", s);
    // a row of scalars takes the value as ABAP's MOVE converts it: APPEND lv TO a string_table appends text
    if (sources && !lines && SCALAR.has(t.type?.row?.k)) v = this.stored(t.type.row, sources, v, s);
    if (t.component) this.fail("an INSERT into a component of an attribute is not supported yet", s);
    if (prepend) {
      if (lines || t.type?.k !== "table") this.fail("INSERT INDEX 1 requires a single row and standard table", s);
      return t.attribute ? `${t.js} = [${v}, ...${t.js}];` : `${t.js}.unshift(${v});`;
    }
    if (t.js.startsWith("this.")) return `${t.js} = [...${t.js}, ${lines ? "..." : ""}${v}];`;
    return `${t.js}.push(${lines ? "..." : ""}${v});`;
  }

  // ----------------------------------------------------------- expressions
  /** A Source: operands and the operators between them, as the ABAP has them.
   *  `copy`: the value is stored - in a local, a row, a component - and a
   *  structure or table must arrive as a copy of its own, as ABAP moves it;
   *  "value": only a VALUE #( ) in it is made whole (see ownArgs( )). */
  source(node, expected, copy = false) {
    if (!node) return "";
    const lead = this.g.lead(node);
    const js = this.sourceBody(node, expected, copy);
    // abap_bool is a boolean here; where ABAP hands it to a string it is "X" or ""
    if ((expected?.k === "string" || expected?.k === "char") && this.typeOfSource(node).k === "bool") {
      return `${lead}(${js} ? "X" : "")`;
    }
    return lead + js;
  }
  /** `mode`: what the operator IN FRONT of this source is, for a source that
   *  is the right-hand rest of a chain - "&&" or "arith". */
  sourceBody(node, expected, copy = false, mode = null) {
    const E = A().Expressions;
    const parts = node.getChildren();
    const first = parts[0];
    const concat = parts.some((p) => isToken(p) && text(p) === "&&");
    const arith = parts.some((p) => !isToken(p) && kind(p) === "ArithOperator");
    // how the first operand takes part: `&&` makes a string of it, arithmetic a number
    const how = mode ?? (concat ? "&&head" : arith ? "arith" : null);
    if ((!isToken(first) || text(first) === "(") && this.hasOp(node, ["div", "mod", "**"])) return this.arith(node);
    if (isToken(first)) {
      const w = lc(text(first));
      if (w === "-" && parts.length === 2) return `-${this.source(parts[1])}`;
      // VALUE #( … ), COND, SWITCH, CONV, xsdbool( ), ( … ) - and the `&& …`
      // or `+ …` that may follow its closing parenthesis
      const close = parts.findIndex((p) => isToken(p) && text(p) === ")");
      if (close < 0) this.fail(`${text(first).toUpperCase()} is not supported yet`, node);
      const alone = close === parts.length - 1;
      let js;
      if (w === "value") js = this.value(node, alone ? expected : undefined, copy && alone);
      else if (w === "cond") js = this.condExpr(node, alone ? expected : undefined, copy && alone);
      else if (w === "switch") js = this.switchExpr(node, alone ? expected : undefined, copy && alone);
      else if (w === "conv") js = this.conv(node);
      else if (w === "xsdbool") js = `(${this.cond(node.findDirectExpression(E.Cond))})`;
      else if (w === "boolc") this.fail("BOOLC( ) is not supported - it answers a string, 'X' or ' ', where abap_false is ''; use XSDBOOL( )", node);
      else if (w === "(") js = `(${this.source(parts[1], undefined, copy && alone)})`;
      else this.fail(`${text(first).toUpperCase()} is not supported yet`, node);
      if (how) js = this.operandAs(how, this.typeOfFirst(node), js, node);
      return js + this.rest(node, close + 1);
    }
    let js = this.operand(first, expected);
    if (copy === true && parts.length === 1 && kind(first) === "FieldChain") js = this.copied(first, js);
    let i = 1;
    // client->get( )-s_config-hash: components after a call
    if (parts[i] && isToken(parts[i]) && text(parts[i]) === "-" && parts[i + 1] && kind(parts[i + 1]) === "ComponentChain") {
      js += "." + parts[i + 1].getChildren().filter((c) => !isToken(c) || text(c) !== "-")
        .filter((c) => isToken(c) ? false : kind(c) === "ComponentName").map((c) => text(c)).join(".");
      i += 2;
    }
    if (how) js = this.operandAs(how, this.typeOfFirst(node), js, node);
    return js + this.rest(node, i);
  }
  /** One operand of `&&` or of arithmetic, as ABAP converts it. In `&&`
   *  abap_bool is "X" or nothing and an integer its digits - JavaScript's `+`
   *  would add two numbers unless the first is a string; a TYPE p or f is
   *  refused, ABAP gives it a format of its own. Arithmetic takes a text as
   *  the number in it, where JavaScript's `+` would append. */
  operandAs(how, type, js, node) {
    if (how === "arith") {
      if (TEXT.has(type.k)) return `Number(${js})`;
      if (["bool", "date", "time", "xstring"].includes(type.k)) {
        this.fail(`a ${type.k === "bool" ? "abap_bool" : `TYPE ${type.k}`} in arithmetic is not supported - ABAP does not add it as JavaScript does`, node);
      }
      return js;
    }
    switch (type.k) {
      case "bool": return `(${js} ? "X" : "")`;
      case "int": return how === "&&head" ? `String(${js})` : js;
      case "packed": case "float": case "xstring":
        this.fail(`a TYPE ${{ packed: "p", float: "f" }[type.k] ?? type.k} in && is not supported - ABAP formats it otherwise`, node);
      // falls through
      default: return js;
    }
  }
  /** Whether the flat operator chain abaplint builds for `a + b DIV c` -
   *  nested to the right - has one of these operators at any depth. */
  hasOp(node, ops) {
    for (const p of node.getChildren()) {
      if (!isToken(p) && kind(p) === "ArithOperator" && ops.includes(lc(text(p)))) return true;
      if (!isToken(p) && kind(p) === "Source" && this.hasOp(p, ops)) return true;
    }
    return false;
  }
  /** An arithmetic chain with DIV or MOD, regrouped by ABAP's precedence -
   *  JavaScript has neither, and Math.floor( ) has to wrap exactly the two
   *  operands the ABAP operator takes. ABAP's DIV and MOD keep the remainder
   *  non-negative; for a positive divisor that is floor and a mod that wraps. */
  arith(node) {
    const items = [];
    const walk = (n) => {
      const parts = n.getChildren();
      let i;
      if (isToken(parts[0]) && text(parts[0]) === "(") { items.push(`(${this.source(parts[1])})`); i = 3; }
      else if (isToken(parts[0])) this.fail(`${text(parts[0]).toUpperCase()} in arithmetic with DIV or MOD is not supported yet`, n);
      else { items.push(this.operandAs("arith", this.typeOfFirst(n), this.operand(parts[0]), n)); i = 1; }
      for (; i < parts.length; i++) {
        const p = parts[i];
        if (!isToken(p) && kind(p) === "ArithOperator") items.push({ op: lc(text(p)) });
        else if (!isToken(p) && kind(p) === "Source") walk(p);
        else this.fail(`${text(p)} in arithmetic is not supported yet`, p);
      }
    };
    walk(node);
    const reduce = (ops, fn) => {
      for (let i = 1; i < items.length;) {
        if (ops.includes(items[i].op)) items.splice(i - 1, 3, fn(items[i - 1], items[i].op, items[i + 1]));
        else i += 2;
      }
    };
    const divisor = (r, op) => {
      if (!/^\d+$/.test(r) || +r === 0) this.fail(`${op.toUpperCase()} by anything but a positive number literal is not supported yet`, node);
      return r;
    };
    reduce(["**"], (l, o, r) => `${l} ** ${r}`);
    reduce(["*", "/", "div", "mod"], (l, o, r) => {
      if (o === "*") return `${l} * ${r}`;
      if (o === "div") return `Math.floor(${l} / ${divisor(r, o)})`;
      if (o === "mod") return `((${l} % ${divisor(r, o)}) + ${r}) % ${r}`;
      this.fail("the operator / is not supported yet - ABAP rounds an integer quotient and raises on zero", node);
    });
    reduce(["+", "-"], (l, o, r) => `${l} ${o} ${r}`);
    return items[0];
  }

  /** `op Source` pairs after the first operand. */
  rest(node, from) {
    const parts = node.getChildren();
    let js = "";
    let mode = null;
    for (let i = from; i < parts.length; i++) {
      const p = parts[i];
      if (isToken(p)) {
        const w = text(p);
        const brk = this.g.breakAt(p.get());
        if (w === "&&") js += brk ? `${brk}+` : " +";
        else this.fail(`the operator ${w} is not supported yet`, node);
        mode = "&&";
        continue;
      }
      if (kind(p) === "ArithOperator") {
        const op = lc(text(p));
        if (!["+", "-", "*"].includes(op)) this.fail(`the operator ${text(p).toUpperCase()} is not supported yet`, p);
        const brk = this.g.lead(p);
        js += brk ? `${brk}${op}` : ` ${op}`;
        mode = "arith";
        continue;
      }
      if (kind(p) === "Source") {
        const lead = this.g.lead(p);
        js += (lead || " ") + this.sourceBody(p, undefined, false, mode);
        continue;
      }
      this.fail(`${kind(p)} is not supported yet`, p);
    }
    return js;
  }

  operand(n, expected) {
    switch (kind(n)) {
      case "Constant": return literalJs(n, expected, (msg) => this.fail(msg, n));
      case "TextElementString": {
        // 'Hello'(004): the text pool's entry for 004, which abapGit keeps beside the class -
        // the literal is what the class says when the pool has none, and what it says here
        const lit = n.getChildren().find((c) => isToken(c) || kind(c) !== "TextElementKey");
        return literalJs(lit, expected, (msg) => this.fail(msg, n));
      }
      case "StringTemplate": return this.template(n);
      case "FieldChain": return this.fieldChain(n).js;
      case "MethodCallChain": return this.callChain(n);
      default: this.fail(`${kind(n)} is not supported yet`, n);
    }
  }

  template(n) {
    let out = "`";
    for (const c of n.getChildren()) {
      if (isToken(c)) {
        let s = text(c);
        s = s.replace(/^[|}]/, "").replace(/[|{]$/, "");
        out += this.templateText(s, c);
        continue;
      }
      if (kind(c) === "StringTemplateSource") {
        if (c.findDirectExpression(A().Expressions.StringTemplateFormatting)) {
          this.fail("string template formatting options are not supported yet", c);
        }
        const src = c.findDirectExpression(A().Expressions.Source);
        const type = this.typeOfSource(src);
        const js = this.sourceBody(src);
        if (type.k === "packed" && isArith(src)) {
          this.fail(`arithmetic on a TYPE p in a string template is not supported - ${CALCULATED}`, c);
        }
        // a TYPE p prints with its decimals: 5.00
        out += type.k === "bool" ? `\${${js} ? "X" : ""}` : type.k === "packed" ? `\${${wrapJs(js)}.toFixed(${type.decimals})}` : `\${${js}}`;
      }
    }
    return `${out}\``;
  }
  /** A literal part of an ABAP string template: ABAP's escapes undone first,
   *  then JavaScript's applied - so `$\{` becomes `\${` and not a ${ that
   *  opens an expression. */
  templateText(s, node) {
    let raw = "";
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch !== "\\") { raw += ch; continue; }
      const e = s[++i];
      if (e === "n") raw += "\n";
      else if (e === "t") raw += "\t";
      else if (e === "r") raw += "\r";
      else if ("\\|{}".includes(e)) raw += e;
      else this.fail(`the escape \\${e} in a string template is not supported`, node);
    }
    return raw.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${")
      .replace(/\n/g, "\\n").replace(/\t/g, "\\t").replace(/\r/g, "\\r")
      .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  }

  fieldChain(n) {
    const first = this.tableLoops?.at(-1);
    if (lc(text(n)) === "sy-tabix" && first?.findAllExpressions(A().Expressions.FieldChain).includes(n))
      return { js: "(_tabix + 1)", type: {k:"int"} };
    if (lc(text(n)) === "sy-index" && this.indexLoops?.at(-1) === "Do") {
      return { js: "sy_index", type: { k: "int" } };
    }
    const parts = n.getChildren();
    let i = 0;
    let base;
    const p0 = parts[0];
    if (kind(p0) === "ClassName") {
      const cls = lc(text(p0));
      const attr = lc(text(parts[2]));
      i = 3;
      if (cls === lc(this.m.name)) base = this.ident(attr, n);
      else if (cls === "z2ui5_if_client") {
        this.g.imports.add("z2ui5_if_client");
        base = { js: `z2ui5_if_client.${attr}`, type: this.frameworkConstant(attr) };
      } else if (cls === "cl_abap_char_utilities") {
        const map = { newline: '"\\n"', horizontal_tab: '"\\t"', cr_lf: '"\\r\\n"' };
        if (!map[attr]) this.fail(`cl_abap_char_utilities=>${attr} is not supported`, n);
        base = { js: map[attr], type: { k: "string" } };
      } else {
        this.fail(`${text(p0)}=>${attr} is not supported`, n);
      }
    } else if (kind(p0) === "SourceField") {
      const name = lc(text(p0));
      if (name === "me" && parts[1] && text(parts[1]) === "->") {
        base = this.attribute(lc(text(parts[2])), n);
        i = 3;
      } else {
        base = this.ident(name, n);
        i = 1;
      }
    } else {
      this.fail(`${kind(p0)} is not supported yet`, n);
    }
    let js = base.js;
    let type = base.type;
    for (; i < parts.length; i++) {
      const p = parts[i];
      if (isToken(p)) {
        const w = text(p);
        if (w === "-") continue;
        if (w === "->") {
          const attr = parts[++i];
          if (type?.k === "ref" && type.to === "z2ui5_if_client") {
            js += `.${lc(text(attr))}`;
            type = this.frameworkConstant(lc(text(attr)));
            continue;
          }
          this.fail(`->${text(attr)} is not supported`, n);
        }
        this.fail(`${w} is not supported here`, n);
      }
      if (kind(p) === "ComponentName") {
        js += `.${text(p)}`;
        type = this.component(type, text(p), n);
        continue;
      }
      if (kind(p) === "ArrowOrDash") continue;
      if (kind(p) === "TableExpression") {
        // itab[ n ]: the row at an index, counted from 1. Only that form - a
        // row by key (itab[ id = 1 ]) or by a secondary key is refused. A row
        // that is not there throws, as CX_SY_ITAB_LINE_NOT_FOUND does in ABAP.
        const inner = p.getChildren().filter((c) => !isToken(c));
        if (inner.length !== 1 || kind(inner[0]) !== "Source" || type?.k !== "table") {
          this.fail("a table expression other than itab[ index ] is not supported yet", p);
        }
        const index = this.source(inner[0], { k: "int" }).trim();
        this.g.helpers.add("row");
        js = `_row(${js}, ${index})`;
        type = type.row;
        continue;
      }
      this.fail(`${kind(p)} is not supported yet`, p);
    }
    return { js, type, attribute: !!base.attribute };
  }

  frameworkConstant(name) {
    const intf = this.m.lib.model("z2ui5_if_client");
    const c = intf?.constants.get(lc(name));
    return c ? c.type : { k: "unknown", name };
  }

  /** A method call chain: an own method, a built-in function, the client,
   *  a view builder, or z2ui5_cl_ui5_view_builder=>factory( ). */
  callChain(n) {
    const E = A().Expressions;
    const parts = n.getChildren();
    let js;
    let recv;             // { kind: "client" | "builder" | "other", type }
    let i = 1;
    const p0 = parts[0];
    if (kind(p0) === "MethodCall") {
      const r = this.ownOrBuiltin(p0);
      js = r.js;
      recv = r.recv;
    } else if (kind(p0) === "FieldChain") {
      const f = this.fieldChain(p0);
      js = f.js;
      recv = this.receiver(f.type);
    } else if (kind(p0) === "ClassName") {
      const cls = lc(text(p0));
      if (cls !== "z2ui5_cl_ui5_view_builder") this.fail(`${text(p0)}=>... is not supported`, p0);
      this.g.imports.add("z2ui5_cl_ui5_view_builder");
      js = "z2ui5_cl_ui5_view_builder";
      recv = { kind: "builder-class" };
    } else if (kind(p0) === "NewObject") {
      this.fail("NEW is supported only as the app of nav_app_call( ) and nav_app_leave( )", p0);
    } else {
      this.fail(`${kind(p0)} is not supported yet`, p0);
    }
    for (; i < parts.length; i++) {
      const p = parts[i];
      if (isToken(p)) {
        const arrow = text(p);
        if (arrow !== "->" && arrow !== "=>") this.fail(`${arrow} is not supported here`, n);
        // the ABAP breaks before `)->`: the `)` closing the previous call opens the row
        const before = this.g.prev.get(p.get());
        const brk = before && before.getStr() === ")" && this.g.rowStart.has(before) ? this.g.breakAt(before) : this.g.breakAt(p.get());
        const call = parts[++i];
        if (kind(call) !== "MethodCall") this.fail(`${kind(call)} after ${arrow} is not supported`, call);
        const name = lc(text(call.findDirectExpression(E.MethodName)));
        const r = this.call(recv, name, call);
        js += `${brk}.${name}${r.args}`;
        if (recv.kind === "client" && (name === "app_state_get_href" || (name === "get_app" && r.args !== "()"))) {
          // asynchronous in cap2UI5's client (plugin/README.md): awaited, in an async main( )
          if (this.def.name !== "main") {
            this.fail(`${name}( ) answers asynchronously in cap2UI5 - call it in main( ), ` +
              `which becomes async, not in a method of its own`, call);
          }
          this.awaits = true;
          js = `(await ${js})`;
        }
        recv = r.recv;
        continue;
      }
      this.fail(`${kind(p)} is not supported yet`, p);
    }
    return js;
  }

  receiver(type) {
    if (type?.k === "ref" && type.to === "z2ui5_if_client") return { kind: "client" };
    if (type?.k === "ref" && type.to === "z2ui5_cl_ui5_view_builder") return { kind: "builder" };
    return { kind: "other", type };
  }

  call(recv, name, call) {
    if (recv.kind === "builder" || recv.kind === "builder-class") {
      const def = this.m.lib.model("z2ui5_cl_ui5_view_builder")?.methods.get(name);
      return { args: this.args(call, {}, def), recv: { kind: "builder" } };
    }
    if (recv.kind === "client") {
      const intf = this.m.lib.model("z2ui5_if_client");
      const def = intf?.methods.get(name);
      if (intf && !def) this.fail(`z2ui5_if_client has no method ${name}`, call);
      if (NOT_WIRED[name]) this.fail(`z2ui5_if_client has no method ${name} - ${NOT_WIRED[name]}`, call);
      const ret = def?.returning?.type ?? { k: "unknown" };
      if (/^_bind(_path)?$/.test(name)) return { args: this.args(call, { val: "path", tab: "path" }, def), recv: this.receiver(ret), type: ret };
      if (name === "nav_app_call" || name === "nav_app_leave") return { args: this.args(call, { app: "app", "": "app" }, def), recv: this.receiver(ret), type: ret };
      return { args: this.args(call, {}, def), recv: this.receiver(ret), type: ret };
    }
    this.fail(`a call on ${recv.type?.name ?? recv.type?.to ?? "this value"} is not supported yet`, call);
  }

  ownOrBuiltin(call) {
    const E = A().Expressions;
    const name = lc(text(call.findDirectExpression(E.MethodName)));
    const def = this.m.methods.get(name);
    if (def) {
      const js = `this.${def.name}${this.ownArgs(def, call)}`;
      return { js, recv: this.receiver(def.returning?.type), type: def.returning?.type };
    }
    const b = this.builtin(name, call);
    if (b !== undefined) return { js: b, recv: { kind: "other" } };
    this.fail(`${name}( ) is no method of this class and no built-in function this translation knows`, call);
  }

  /** The parameters of a call as the client and the view builder take them:
   *  nothing, one positional value, or one object with the ABAP names. */
  args(call, special = {}, def) {
    const E = A().Expressions;
    const param = call.findDirectExpression(E.MethodCallParam);
    const inner = param.getChildren().filter((c) => !isToken(c));
    if (!inner.length) return "()";
    const node = inner[0];
    const types = Object.fromEntries((def?.importing ?? []).map((p) => [lc(p.name), p.type]));
    if (kind(node) === "Source") {
      const how = special[""] ?? special.val;
      const ps = def?.importing ?? [];
      const pref = ps.find((p) => lc(p.name) === ps.preferred) ?? ps.find((p) => !p.optional) ?? ps[0];
      return `(${this.arg(node, how, pref?.type)})`;
    }
    if (kind(node) === "ParameterListS") return `(${this.named(node.findAllExpressions(E.ParameterS), special, types)})`;
    if (kind(node) === "MethodParameters") {
      const words = node.getChildren().filter(isToken).map((t) => lc(text(t)));
      if (words.some((w) => w !== "exporting")) this.fail("IMPORTING / CHANGING / RECEIVING in a call is not supported", node);
      return `(${this.named(node.findAllExpressions(E.ParameterS), special, types)})`;
    }
    this.fail(`${kind(node)} is not supported yet`, node);
  }
  named(params, special = {}, types = {}, copy = false) {
    const E = A().Expressions;
    let out = "{";
    params.forEach((p, idx) => {
      const nameNode = p.findDirectExpression(E.ParameterName);
      const eq = p.getChildren().find((c) => isToken(c) && text(c) === "=");
      const src = p.findDirectExpression(E.Source);
      const lead = this.g.lead(p);
      const prevLast = idx ? params[idx - 1].getLastToken() : null;
      const sep = idx ? (lead ? "," : `,${this.g.gap(prevLast, nameNode.getFirstToken())}`) : (lead ? "" : " ");
      const name = lc(text(nameNode));
      const gapEq = this.g.gap(nameNode.getLastToken(), eq.get());
      this.g.used.add(src.getFirstToken());
      out += `${sep}${lead}${name}:${gapEq}${this.arg(src, special[name], types[name], copy)}`;
    });
    return `${out} }`;
  }
  arg(src, how, expected, copy = false) {
    if (how === "path") return JSON.stringify(this.bindPath(src));
    if (how === "app") {
      const E = A().Expressions;
      const chain = src.findDirectExpression(E.MethodCallChain);
      const nw = chain?.getChildren().length === 1 ? chain.findDirectExpression(E.NewObject) : null;
      if (nw) {
        const cls = nw.findFirstExpression(E.TypeName);
        if (!cls || nw.findDirectExpression(E.ParameterListS) || nw.findDirectExpression(E.Source)) {
          this.fail("NEW with constructor parameters is not supported", nw);
        }
        return JSON.stringify(text(cls).toUpperCase());
      }
    }
    return this.source(src, expected, copy);
  }
  /** _bind( ) takes the field's name: an attribute, or a component of one. */
  bindPath(src) {
    const E = A().Expressions;
    const chain = src.getChildren().length === 1 ? src.findDirectExpression(E.FieldChain) : null;
    if (!chain) this.fail(`_bind( ${text(src)} ): only an attribute or a component of one can be bound by name`, src);
    const parts = chain.getChildren();
    let i = 0;
    let name = lc(text(parts[0]));
    if (name === "me" && parts[1] && text(parts[1]) === "->") { name = lc(text(parts[2])); i = 3; } else i = 1;
    if (this.locals.has(name) || !this.m.attributes.some((a) => lc(a.name) === name)) {
      this.fail(`_bind( ${text(src)} ): ${name} is no attribute - only an attribute can be bound by name`, src);
    }
    const comps = parts.slice(i).filter((p) => !isToken(p) && kind(p) === "ComponentName").map((p) => text(p));
    if (parts.slice(i).some((p) => !isToken(p) && kind(p) !== "ComponentName")) this.fail(`_bind( ${text(src)} ) is not supported`, src);
    return [this.m.attributes.find((a) => lc(a.name) === name).name, ...comps].join("-");
  }

  /** The arguments of a call of the class's own method. A VALUE #( ) among
   *  them is the whole structure, every row of it - "value": complete and
   *  converted as a stored VALUE is, without copying what is not a VALUE. As
   *  an argument it used to hold only the components it named, and the
   *  method that copied the parameter threw on the table it left out. */
  ownArgs(def, call) {
    const E = A().Expressions;
    const param = call.findDirectExpression(E.MethodCallParam);
    const inner = param.getChildren().filter((c) => !isToken(c));
    const ps = def.importing;
    if (!inner.length) return "()";
    const node = inner[0];
    // an abap_bool parameter is true / false here: a character "X" passed to
    // it stayed "X", and `iv = abap_true` in the method never held
    const boolArg = (p, src) => {
      if (p?.type?.k === "bool" && src && !isLiteral(src) && this.typeOfSource(src).k !== "bool") {
        this.fail(`a value that is no abap_bool passed to ${p.name}, an abap_bool, is not supported - ` +
          "ABAP keeps the value, and only 'X' is abap_true; pass xsdbool( … )", src);
      }
    };
    if (kind(node) === "Source") {
      boolArg(ps.length === 1 ? ps[0] : ps.find((p) => lc(p.name) === ps.preferred) ?? ps.find((p) => !p.optional), node);
    } else {
      for (const p of node.findAllExpressions(A().Expressions.ParameterS)) {
        const name = lc(text(p.findDirectExpression(A().Expressions.ParameterName)));
        boolArg(ps.find((x) => lc(x.name) === name), p.findDirectExpression(A().Expressions.Source));
      }
    }
    if (kind(node) === "Source") {
      if (ps.length === 1) return `(${this.source(node, ps[0].type, "value")})`;
      const pref = ps.find((p) => lc(p.name) === ps.preferred) ?? ps.find((p) => !p.optional);
      return `({ ${pref.name}: ${this.source(node, pref.type, "value")} })`;
    }
    const list = node.findAllExpressions(E.ParameterS);
    if (kind(node) === "MethodParameters" && node.getChildren().filter(isToken).some((t) => lc(text(t)) !== "exporting")) {
      this.fail("IMPORTING / CHANGING / RECEIVING in a call is not supported", node);
    }
    if (ps.length === 1 && list.length === 1) return `(${this.source(list[0].findDirectExpression(E.Source), ps[0].type, "value")})`;
    return `(${this.named(list, {}, Object.fromEntries(ps.map((p) => [lc(p.name), p.type])), "value")})`;
  }

  builtin(name, call) {
    const E = A().Expressions;
    const param = call.findDirectExpression(E.MethodCallParam);
    const inner = param.getChildren().filter((c) => !isToken(c))[0];
    const named = {};
    let single;
    if (inner && kind(inner) === "Source") single = inner;
    else if (inner) for (const p of inner.findAllExpressions(E.ParameterS)) named[lc(text(p.findDirectExpression(E.ParameterName)))] = p.findDirectExpression(E.Source);
    const val = single ?? named.val;
    const wrap = (js) => (/^[\w$.]+(\(\))?$/.test(js) ? js : `(${js})`);
    const v = () => wrap(this.source(val));
    // a text function takes text: a number is converted as MOVE to a string
    // converts it, where `lv_int.length` was undefined
    const str = (src) => this.stored({ k: "string" }, src, this.source(src, { k: "string" }), call);
    const sv = () => wrap(str(val));
    const only = (...allowed) => {
      const extra = Object.keys(named).filter((k) => !allowed.includes(k));
      if (extra.length) this.fail(`${name}( ${extra.join(", ")} = … ) is not supported yet`, call);
    };
    switch (name) {
      case "line_exists": {
        const match = single && /^(\w+)\s*\[\s*(\w+) = (\w+)-(\w+)\s*\]$/i.exec(text(single));
        if (!match) this.fail("LINE_EXISTS needs a single string key and structure component",call);
        const t=this.ident(match[1],call), src=this.ident(match[3],call);
        const key=t.type?.row?.fields?.find(f=>lc(f.name)===lc(match[2]));
        const field=src.type?.fields?.find(f=>lc(f.name)===lc(match[4]));
        if (key?.type.k!=="string" || field?.type.k!=="string") this.fail("LINE_EXISTS requires string fields",call);
        return `((value) => ${t.js}.some(row => row.${key.name} === value))(${src.js}.${field.name})`;
      }
      case "contains": {
        only("val","sub");
        if (!val || !named.sub || !/^`[^`]+`$/.test(text(named.sub))) this.fail("CONTAINS requires a nonempty literal substring",call);
        return `${sv()}.includes(${str(named.sub)})`;
      }
      case "translate": {
        only("val","from","to");
        if (!val || !named.from || !named.to) this.fail("TRANSLATE needs val, from and to",call);
        return `((s, f, t) => s.split("").map(c => f.includes(c) ? t.charAt(f.indexOf(c)) : c).join(""))(${str(val)}, ${str(named.from)}, ${str(named.to)})`;
      }
      case "lines": return `${v()}.length`;
      case "strlen": return `${sv()}.length`;
      // numofchar( ) counts no trailing blanks, in a string either
      case "numofchar": return `${sv()}.trimEnd().length`;
      case "to_upper": this.g.helpers.add("upper"); return `_upper(${str(val)})`;
      case "to_lower": this.g.helpers.add("lower"); return `_lower(${str(val)})`;
      case "find": {
        only("val", "sub", "case");
        const caseless = named.case && lc(text(named.case)) === "abap_false";
        if (named.case && !caseless && lc(text(named.case)) !== "abap_true") this.fail("find( case = … ) takes abap_true or abap_false", call);
        if (caseless) this.g.helpers.add("lower");
        return caseless
          ? `_lower(${str(val)}).indexOf(_lower(${str(named.sub)}))`
          : `${sv()}.indexOf(${str(named.sub)})`;
      }
      case "replace": {
        only("val", "sub", "with", "occ");
        const occ = named.occ ? text(named.occ) : "1";
        if (occ !== "0" && occ !== "1") this.fail("replace( occ = … ) other than 0 and 1 is not supported", call);
        const w = str(named.with);
        const repl = /^"[^$]*"$/.test(w) ? w : `() => ${w}`;
        return `${sv()}.${occ === "0" ? "replaceAll" : "replace"}(${str(named.sub)}, ${repl})`;
      }
      case "substring": {
        only("val", "off", "len");
        const off = named.off ? this.source(named.off, { k: "int" }) : "0";
        this.g.helpers.add("sub");
        return `_sub(${str(val)}, ${off}${named.len ? `, ${this.source(named.len, { k: "int" })}` : ""})`;
      }
      case "substring_after": case "substring_before": {
        only("val", "sub");
        const s = sv();
        const sub = wrap(str(named.sub));
        return name === "substring_after"
          ? `(${s}.includes(${sub}) ? ${s}.slice(${s}.indexOf(${sub}) + ${sub}.length) : "")`
          : `(${s}.includes(${sub}) ? ${s}.slice(0, ${s}.indexOf(${sub})) : "")`;
      }
      default: return undefined;
    }
  }

  // --------------------------------------------------------------- VALUE #
  value(node, expected, copy = false) {
    const E = A().Expressions;
    const typeNode = node.findDirectExpression(E.TypeNameOrInfer);
    let type = expected;
    if (typeNode && text(typeNode) !== "#") type = resolveType(this.m, text(typeNode), typeNode.getFirstToken());
    if (type?.sorted) this.fail(SORTED, node);
    const body = node.findDirectExpression(E.ValueBody);
    if (!body) {
      if (type?.k === "table") return "[]";
      if (type?.k && type.k !== "unknown") return this.g.initial(type, "plain", node);
      this.fail("VALUE #( ) of a type this translation cannot see", node);
    }
    // A literal index can miss without suppressing errors in other expressions.
    const optional = /^(\w+)\s*\[\s*([1-9]\d*)\s*\] OPTIONAL$/i.exec(text(body));
    if (optional && text(typeNode) === "#") {
      const t = this.ident(optional[1], body);
      const row = t.type?.row;
      if (t.type?.k !== "table" || !row || t.type.sorted) this.fail("OPTIONAL requires a known standard table", body);
      const access = `${t.js}[${Number(optional[2])-1}]`;
      const value = `(${access} ?? ${this.g.initial(row, "plain", body)})`;
      const expr = this.g.copyExpr(value, row);
      if (!expr) this.fail("Unsupported OPTIONAL row type", body);
      return expr;
    }
    const series = /^for (\w+) = 1 until \1 > ([1-9]\d{0,4})$/i.exec(text(body.findDirectExpression(E.For) ?? body));
    if (series && type?.k === "table" && body.getChildren().length === 2 && children(body,"ValueBodyLine").length === 1) {
      const key = lc(series[1]);
      if (this.locals.has(key)) this.fail("FOR needs a new variable",body);
      this.locals.set(key,{name:key, js:jsName(key), type:{k:"int"}});
      try {
        const row = this.valueLine(children(body,"ValueBodyLine")[0], type.row, copy);
        return `Array.from({ length: ${series[2]} }, (_, _offset) => { const ${jsName(key)} = _offset + 1; return ${row}; })`;
      } finally { this.locals.delete(key); }
    }
    for (const c of body.getChildren()) {
      if (isToken(c) && ["base", "for", "let", "default", "optional"].includes(lc(text(c)))) {
        this.fail(`VALUE #( ${text(c).toUpperCase()} … ) is not supported yet`, c);
      }
      if (!isToken(c) && ["For", "Let"].includes(kind(c))) this.fail(`VALUE #( ${kind(c).toUpperCase()} … ) is not supported yet`, c);
    }
    const lines = children(body, "ValueBodyLine");
    if (lines.length) {
      const rowType = type?.k === "table" ? type.row : undefined;
      // A component specified before a row applies to all subsequent rows.
      // Only duplicate literal expressions. Re-evaluating a call per row would change it.
      const defaults = new Map();
      const inherited = new Map();
      for (const part of body.getChildren()) {
        if (isToken(part)) continue;
        if (kind(part) === "FieldAssignment") {
          const value = text(part.findDirectExpression(E.Source));
          if (!/^(?:\d+|`(?:[^`]|``)*`|'(?:[^']|'')*'|abap_true|abap_false)$/i.test(value))
            this.fail("Only literal row defaults in VALUE are supported", part);
          defaults.set(lc(text(part.findDirectExpression(E.FieldSub))), part);
        } else if (kind(part) === "ValueBodyLine" && defaults.size) {
          inherited.set(part, [...defaults.values()]);
        }
      }
      let out = "[";
      lines.forEach((line, idx) => {
        const lead = this.g.lead(line);
        const sep = idx ? "," : "";
        out += `${sep}${lead || (idx ? " " : " ")}${this.valueLine(line, rowType, copy, inherited.get(line))}`;
      });
      return `${out} ]`;
    }
    return this.fieldsLiteral(children(body, "FieldAssignment"), type, copy);
  }
  valueLine(line, rowType, copy, defaults = []) {
    const E = A().Expressions;
    const assigns = children(line, "FieldAssignment");
    if (defaults.length) {
      if (line.findDirectExpression(E.Source)) this.fail("Whole rows with VALUE defaults are not supported", line);
      const named = new Set(assigns.map(a => lc(text(a.findDirectExpression(E.FieldSub)))));
      const shared = defaults.filter(a => !named.has(lc(text(a.findDirectExpression(E.FieldSub)))));
      return this.fieldsLiteral([...shared, ...assigns], rowType, copy);
    }
    if (assigns.length) return this.fieldsLiteral(assigns, rowType, copy);
    const src = line.findDirectExpression(E.Source);
    if (src) return copy && rowType ? this.stored(rowType, src, this.source(src, rowType, copy), line) : this.source(src, rowType, copy);
    // ( ): an initial row
    return rowType && rowType.k !== "unknown" ? this.g.initial(rowType, "plain", line) : "{}";
  }
  fieldsLiteral(assigns, type, copy) {
    const E = A().Expressions;
    let out = "{";
    assigns.forEach((a, idx) => {
      const sub = a.findDirectExpression(E.FieldSub);
      const eq = a.getChildren().find((c) => isToken(c) && text(c) === "=");
      const src = a.findDirectExpression(E.Source);
      const lead = this.g.lead(a);
      const prevLast = idx ? assigns[idx - 1].getLastToken() : null;
      const sep = idx ? (lead ? "," : `,${this.g.gap(prevLast, sub.getFirstToken())}`) : (lead ? "" : " ");
      const name = text(sub);
      if (name.includes("-")) this.fail("a component path in VALUE #( ) is not supported", a);
      const ftype = type?.k === "struct" ? type.fields.find((f) => lc(f.name) === lc(name))?.type : undefined;
      this.g.used.add(src.getFirstToken());
      let value = this.source(src, ftype, copy);
      if (copy && ftype) value = this.stored(ftype, src, value, a);
      out += `${sep}${lead}${name}:${this.g.gap(sub.getLastToken(), eq.get())}${value}`;
    });
    // a component VALUE leaves out is initial - where the value is stored in
    // a local, which no box fills in (an attribute's is, lib/define-app.js)
    if (copy && type?.k === "struct") {
      const named = new Set(assigns.map((a) => lc(text(a.findDirectExpression(E.FieldSub)))));
      for (const f of type.fields) {
        if (named.has(lc(f.name))) continue;
        out += `${out === "{" ? " " : ", "}${f.name}: ${this.g.initial(f.type, "plain", assigns[0])}`;
      }
    }
    return `${out} }`;
  }

  condExpr(node, expected, copy = false) {
    const E = A().Expressions;
    const body = node.findDirectExpression(E.CondBody);
    const parts = body.getChildren();
    let out = "(";
    let els = null;
    let firstType;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!isToken(p)) continue;
      const w = lc(text(p));
      if (w === "when") {
        const brk = i ? this.g.breakAt(p.get()) : "";
        const cond = this.cond(parts[i + 1]);
        const then = parts[i + 3];
        firstType ??= this.typeOfSource(then);
        out += `${i ? `${brk || " "}: ` : ""}${cond} ? ${this.branch(then, expected ?? firstType, copy)}`;
        i += 3;
      } else if (w === "else") {
        els = { tok: p, src: parts[i + 1] };
        i += 1;
      } else if (w === "let" || w === "throw") {
        this.fail(`COND #( ${w.toUpperCase()} … ) is not supported yet`, p);
      }
    }
    const t = expected ?? firstType;
    const brk = els ? this.g.breakAt(els.tok.get()) : "";
    const elseJs = els ? this.branch(els.src, t, copy) : this.fallback(t, node);
    return `${out}${brk || " "}: ${elseJs})`;
  }
  switchExpr(node, expected, copy = false) {
    const E = A().Expressions;
    const body = node.findDirectExpression(E.SwitchBody);
    const parts = body.getChildren();
    const subjectType = this.typeOfSource(parts[0]);
    const subjectJs = this.source(parts[0]);
    // ABAP evaluates the operand once: a call in it is bound, not repeated per WHEN
    const whens = parts.filter((p) => isToken(p) && lc(text(p)) === "when").length;
    const simple = whens < 2 || /^[\w$.]+$/.test(subjectJs);
    const subject = simple ? subjectJs : "_switch";
    let out = "(";
    let els = null;
    let firstType;
    let first = true;
    for (let i = 1; i < parts.length; i++) {
      const p = parts[i];
      if (!isToken(p)) continue;
      const w = lc(text(p));
      if (w === "when") {
        const brk = this.g.breakAt(p.get());
        // compared as CASE compares: a number and a text as numbers
        const value = parts[i + 1];
        const vt = this.typeOfSource(value);
        if (TEXT.has(subjectType.k) && NUMERIC.has(vt.k)) {
          this.fail("a number in a WHEN of a SWITCH on a text is not supported - ABAP compares the text as a number", value);
        }
        const when = NUMERIC.has(subjectType.k) && TEXT.has(vt.k) && !isLiteral(value)
          ? `Number(${this.source(value)})` : this.source(value, subjectType);
        const then = parts[i + 3];
        firstType ??= this.typeOfSource(then);
        out += `${first ? "" : `${brk || " "}: `}${subject} === ${when} ? ${this.branch(then, expected ?? firstType, copy)}`;
        first = false;
        i += 3;
      } else if (w === "else") {
        els = { tok: p, src: parts[i + 1] };
        i += 1;
      } else if (w === "let" || w === "throw") {
        this.fail(`SWITCH #( ${w.toUpperCase()} … ) is not supported yet`, p);
      }
    }
    const t = expected ?? firstType;
    const brk = els ? this.g.breakAt(els.tok.get()) : "";
    const elseJs = els ? this.branch(els.src, t, copy) : this.fallback(t, node);
    const js = `${out}${brk || " "}: ${elseJs})`;
    if (simple) return js;
    return /\bawait\b/.test(js) ? `(await (async (_switch) => ${js})(${subjectJs}))` : `((_switch) => ${js})(${subjectJs})`;
  }
  /** The type DATA( ) takes from a '…' literal: TYPE c of its length, not a
   *  string - `DATA(lv) = 'A'. lv = 'EDIT'.` keeps 'E' in ABAP. So does a
   *  COND # / SWITCH # whose first THEN is one. null for anything else. */
  charLiteralType(src) {
    const quote = (n) => {
      const parts = n?.getChildren() ?? [];
      if (parts.length !== 1 || kind(parts[0]) !== "Constant") return null;
      const t = text(parts[0]).trim();
      if (!t.startsWith("'")) return null;
      return { k: "char", length: Math.max(1, t.slice(1, t.lastIndexOf("'")).replace(/''/g, "'").length) };
    };
    const direct = quote(src);
    if (direct) return direct;
    const parts = src.getChildren();
    const w = isToken(parts[0]) ? lc(text(parts[0])) : "";
    if (w !== "cond" && w !== "switch") return null;
    const E = A().Expressions;
    const t = src.findDirectExpression(E.TypeNameOrInfer);
    if (t && text(t) !== "#") return null;
    const body = (src.findDirectExpression(w === "cond" ? E.CondBody : E.SwitchBody)?.getChildren() ?? []);
    const then = body.findIndex((c) => isToken(c) && lc(text(c)) === "then");
    return then < 0 ? null : quote(body.slice(then + 1).find((c) => !isToken(c)));
  }
  /** A THEN or ELSE of COND / SWITCH: converted to the expression's type as
   *  a move converts it - `COND i( … ELSE lv_text )` held the text, and the
   *  next `+ 1` appended. */
  branch(src, type, copy) {
    const js = this.source(src, type, copy);
    if (!type || !SCALAR.has(type.k) || isLiteral(src)) return js;
    const st = this.typeOfSource(src);
    if (st.k === type.k && (st.k !== "packed" || st.decimals <= type.decimals) && st.length === type.length) return js;
    return this.stored(type, src, js, src);
  }
  fallback(type, node) {
    if (!type || type.k === "unknown") this.fail("COND / SWITCH without ELSE, of a type this translation cannot see", node);
    return type.k === "table" ? "[]" : this.g.initial(type, "plain", node);
  }
  conv(node) {
    const E = A().Expressions;
    const type = lc(text(node.findDirectExpression(E.TypeNameOrInfer)));
    const src = node.findDirectExpression(E.ConvBody).findDirectExpression(E.Source);
    // abap_bool converts to "X" or ""; a number without ABAP's trailing sign position ("0 ")
    if (type === "string") {
      const st = this.typeOfSource(src);
      if (st.k === "bool") return `(${this.source(src)} ? "X" : "")`;
      if (st.k === "packed" && isArith(src)) this.fail(`CONV string( ) of arithmetic on a TYPE p is not supported - ${CALCULATED}`, node);
      if (st.k === "packed") return `${wrapJs(this.source(src))}.toFixed(${st.decimals})`;
      if (st.k === "float") this.fail("CONV string( ) of a TYPE f is not supported - ABAP formats it otherwise", node);
      return `String(${this.source(src)})`;
    }
    this.fail(`CONV ${type}( ) is not supported yet`, node);
  }

  // ------------------------------------------------------------ conditions
  cond(node) {
    const E = A().Expressions;
    let out = "";
    for (const c of node.getChildren()) {
      if (isToken(c)) {
        const w = lc(text(c));
        const brk = this.g.breakAt(c.get());
        if (w === "and") out += ` ${brk}&&`;
        else if (w === "or") out += ` ${brk}||`;
        else if (w === "not") out += `${brk}!`;
        else this.fail(`${text(c)} in a condition is not supported yet`, node);
        continue;
      }
      if (kind(c) === "Compare") out += (out && !out.endsWith("!") ? " " : "") + this.compare(c);
      else if (kind(c) === "CondSub") {
        const not = hasWord(c, "not");
        const lead = this.g.lead(c);
        out += `${out && !out.endsWith("!") ? " " : ""}${lead}${not ? "!" : ""}(${this.cond(c.findDirectExpression(E.Cond))})`;
      } else this.fail(`${kind(c)} is not supported yet`, c);
    }
    return out;
  }

  compare(node) {
    const lead = this.g.lead(node);
    const kids = node.getChildren();
    const words = kids.filter(isToken).map((t) => lc(text(t)));
    const sources = children(node, "Source");
    // a predicative call is IS NOT INITIAL: JavaScript's truthiness held an
    // empty table, "0000" and "00000000" for true
    const predicative = (call, not) => {
      const type = this.callType(call);
      const js = this.callChain(call);
      if (type.k === "bool" || type.k === "unknown") return `${not ? "!" : ""}${js}`;
      return this.initialTest(js, type, !not, call);
    };
    if (!sources.length && kids.length === 1 && kind(kids[0]) === "MethodCallChain") return lead + predicative(kids[0], false);
    if (words[0] === "not" && kids.length === 2 && kind(kids[1]) === "MethodCallChain") return lead + predicative(kids[1], true);
    // `NOT a = b`: abaplint puts the NOT into the comparison it negates
    const leadingNot = isToken(kids[0]) && lc(text(kids[0])) === "not";
    if (words.includes("is")) {
      const src = sources[0];
      const type = this.typeOfSource(src);
      const js = this.source(src);
      // NOT a IS NOT INITIAL is a IS INITIAL
      const not = words.filter((w) => w === "not").length % 2 === 1;
      if (words.includes("initial")) return lead + this.initialTest(js, type, not, node);
      this.fail(`IS ${words.filter((w) => w !== "is" && w !== "not").join(" ").toUpperCase()} is not supported yet`, node);
    }
    if (words.includes("between")) this.fail("BETWEEN is not supported yet", node);
    if (words.includes("in")) this.fail("IN (a range) is not supported yet", node);
    const op = child(node, "CompareOperator");
    if (!op || sources.length !== 2) this.fail("this comparison is not supported yet", node);
    const [a, b] = sources;
    const ta = this.typeOfSource(a);
    const tb = this.typeOfSource(b);
    if ([ta, tb].some((t) => ["struct", "table", "range"].includes(t.k))) {
      this.fail("comparing structures or tables is not supported - JavaScript's === compares whether they are the same object", node);
    }
    const literal = (src) => src.getChildren().length === 1 && kind(src.getChildren()[0]) === "Constant";
    const o = lc(text(op));
    const w = wrapJs;
    let left;
    let right;
    if (o === "co" || o === "cn") {
      // CO and CN count the trailing blanks of a TYPE c: a c LENGTH 10 holding
      // '123' is not CO '0123456789', and CO '0123456789 ' keeps its blank
      const blanks = (src, type) => {
        if (literal(src) && /^'.*'$/s.test(text(src).trim())) return jsString(text(src).trim().slice(1, -1).replace(/''/g, "'"));
        const js = this.source(src);
        return type.k === "char" && type.length ? `${w(js)}.padEnd(${type.length})` : js;
      };
      left = blanks(a, ta);
      right = blanks(b, tb);
    } else if (ta.k === "bool" && literal(b)) {
      // flag = 'X': the literal is the abap_bool, not the flag a string
      left = this.source(a);
      right = this.source(b, ta);
    } else if (tb.k === "bool" && literal(a)) {
      left = this.source(a, tb);
      right = this.source(b);
    } else if (NUMERIC.has(ta.k) && TEXT.has(tb.k) && !literal(b)) {
      // a number and a text: ABAP compares the numbers
      left = this.source(a);
      right = `Number(${this.source(b)})`;
    } else if (TEXT.has(ta.k) && NUMERIC.has(tb.k) && !literal(a)) {
      left = `Number(${this.source(a)})`;
      right = this.source(b);
    } else if (((ta.k === "numc" && TEXT.has(tb.k) && tb.k !== "numc" && !literal(b)) ||
      (tb.k === "numc" && TEXT.has(ta.k) && ta.k !== "numc" && !literal(a))) && o !== "cs" && o !== "ns") {
      // a TYPE n and a text: ABAP compares them as numbers - "005" and "5" are equal
      left = `Number(${this.source(a)})`;
      right = `Number(${this.source(b)})`;
    } else {
      left = this.source(a, tb);
      right = this.source(b, ta);
    }
    let expr;
    switch (o) {
      case "cs": this.g.helpers.add("upper"); expr = `_upper(${left}).includes(_upper(${right}))`; break;
      case "ns": this.g.helpers.add("upper"); expr = `!_upper(${left}).includes(_upper(${right}))`; break;
      case "co": expr = `[...${w(left)}].every((c) => ${w(right)}.includes(c))`; break;
      case "cn": expr = `![...${w(left)}].every((c) => ${w(right)}.includes(c))`; break;
      default: expr = `${left} ${this.operator(op)} ${right}`;
    }
    return lead + (leadingNot ? `!(${expr})` : expr);
  }
  operator(op) {
    const o = lc(text(op));
    const map = { "=": "===", eq: "===", "<>": "!==", "><": "!==", ne: "!==", "<": "<", lt: "<", ">": ">", gt: ">", "<=": "<=", "=<": "<=", le: "<=", ">=": ">=", "=>": ">=", ge: ">=" };
    if (!map[o]) this.fail(`the comparison ${text(op).toUpperCase()} is not supported yet`, op);
    return map[o];
  }
  initialTest(js, type, not, node) {
    const w = wrapJs(js);
    switch (type.k) {
      case "string": case "char": return `${w} ${not ? "!==" : "==="} ""`;
      case "int": case "float": case "packed": return `${w} ${not ? "!==" : "==="} 0`;
      case "bool": return `${w} ${not ? "!==" : "==="} false`;
      case "table": return `${w}.length ${not ? "!==" : "==="} 0`;
      case "struct": {
        const checks = type.fields.map(f=>this.initialTest("_value."+f.name, f.type, false, node));
        return `${not ? "!" : ""}((_value) => ${checks.join(" && ") || "true"})(${js})`;
      }
      default: this.fail(`IS INITIAL of a ${type.k === "unknown" ? "value whose type this translation cannot see" : type.k}`, node);
    }
  }

  // ------------------------------------------------------------------ types
  typeOfSource(node) {
    if (!node) return { k: "unknown" };
    const parts = node.getChildren();
    if (parts.some((p) => isToken(p) && text(p) === "&&")) return { k: "string" };
    if (parts.some((p) => !isToken(p) && kind(p) === "ArithOperator")) return this.arithType(node);
    return this.typeOfFirst(node);
  }
  /** The type of what a source starts with - an operand, or a VALUE, COND, … -
   *  the operators after it aside. */
  typeOfFirst(node) {
    const E = A().Expressions;
    const parts = node.getChildren();
    const first = parts[0];
    if (isToken(first)) {
      const w = lc(text(first));
      if (w === "xsdbool" || w === "boolc") return { k: "bool" };
      if (w === "conv" || w === "value") {
        const t = node.findDirectExpression(E.TypeNameOrInfer);
        const body = node.findDirectExpression(E.ValueBody);
        const row = body && /^(\w+)\s*\[\s*[1-9]\d*\s*\] OPTIONAL$/i.exec(text(body));
        if (row && t && text(t) === "#") return this.ident(row[1],body).type?.row ?? { k:"unknown" };
        return t && text(t) !== "#" ? resolveType(this.m, text(t), t.getFirstToken()) : { k: "unknown" };
      }
      if (w === "cond" || w === "switch") {
        // the type it names, else what its first THEN gives - not SWITCH's
        // operand, nor the value a WHEN compares it with
        const t = node.findDirectExpression(E.TypeNameOrInfer);
        if (t && text(t) !== "#") return resolveType(this.m, text(t), t.getFirstToken());
        const body = (node.findDirectExpression(w === "cond" ? E.CondBody : E.SwitchBody)?.getChildren() ?? []);
        const then = body.findIndex((c) => isToken(c) && lc(text(c)) === "then");
        return this.typeOfSource(then < 0 ? null : body.slice(then + 1).find((c) => !isToken(c)));
      }
      if (w === "(" || w === "-") return this.typeOfSource(parts[1]);
      return { k: "unknown" };
    }
    let type;
    switch (kind(first)) {
      case "Constant": type = /^-?\d+$/.test(text(first)) ? { k: "int" } : { k: "string" }; break;
      case "TextElementString": case "StringTemplate": type = { k: "string" }; break;
      case "FieldChain": {
        try { type = this.fieldChainType(first); } catch { type = { k: "unknown" }; }
        break;
      }
      case "MethodCallChain": type = this.callType(first); break;
      default: type = { k: "unknown" };
    }
    if (parts[1] && isToken(parts[1]) && text(parts[1]) === "-" && parts[2] && kind(parts[2]) === "ComponentChain") {
      for (const c of children(parts[2], "ComponentName")) type = this.component(type, text(c));
    }
    return type;
  }
  /** The calculation type of an arithmetic chain: f if an operand is f, else
   *  p if one is p, else i - ABAP's order, in which f outranks p. */
  arithType(node) {
    const types = [];
    const walk = (n) => {
      const parts = n.getChildren();
      types.push(this.typeOfFirst(n));
      const close = isToken(parts[0]) ? parts.findIndex((p) => isToken(p) && text(p) === ")") : 0;
      parts.forEach((p, i) => { if (i > close && !isToken(p) && kind(p) === "Source") walk(p); });
    };
    walk(node);
    // ** answers a TYPE f in ABAP, whatever its operands
    if (node.findAllExpressions(A().Expressions.ArithOperator).some((o) => text(o) === "**")) return { k: "float" };
    if (types.some((t) => t.k === "float")) return { k: "float" };
    const packed = types.filter((t) => t.k === "packed");
    if (packed.length) return { k: "packed", length: 16, decimals: Math.max(...packed.map((t) => t.decimals)) };
    // a text operand makes it a decimal number in ABAP's calculation, not an
    // integer: `lv_i = lv_text + 1` rounds 2.7 + 1 to 4. Written as JavaScript
    // computes it, and refused where it is stored into an integer
    if (types.some((t) => t.k === "string" || t.k === "char")) return { k: "int", text: true };
    return { k: "int" };
  }
  /** A local, parameter or constant, read to be stored: its copy. A read of
   *  an attribute is a copy already (lib/app/proxy.js). */
  copied(chain, js) {
    const used = new Set(this.g.used);
    const f = this.fieldChain(chain);
    this.g.used = used;
    if (f.attribute || SCALAR.has(f.type?.k)) return js;
    const copy = this.g.copyExpr(js, f.type);
    if (copy === null) return js;
    return copy;
  }
  fieldChainType(n) {
    const used = new Set(this.g.used);
    const r = this.fieldChain(n);
    this.g.used = used;                 // a type question must not consume line breaks
    return r.type;
  }
  callType(n) {
    const E = A().Expressions;
    const parts = n.getChildren();
    let type;
    let recv;
    const p0 = parts[0];
    if (kind(p0) === "MethodCall") {
      const name = lc(text(p0.findDirectExpression(E.MethodName)));
      const def = this.m.methods.get(name);
      if (def) type = def.returning?.type ?? { k: "unknown" };
      else if (name === "contains" || name === "line_exists") type = { k:"bool" };
      else type = ["lines", "strlen", "numofchar", "find"].includes(name) ? { k: "int" } : { k: "string" };
    } else if (kind(p0) === "FieldChain") {
      try { type = this.fieldChainType(p0); } catch { type = { k: "unknown" }; }
    } else if (kind(p0) === "ClassName") type = { k: "ref", to: "z2ui5_cl_ui5_view_builder" };
    for (let i = 1; i < parts.length; i++) {
      if (!isToken(parts[i]) && kind(parts[i]) === "MethodCall") {
        recv = this.receiver(type);
        const name = lc(text(parts[i].findDirectExpression(E.MethodName)));
        if (recv.kind === "client") {
          type = this.m.lib.model("z2ui5_if_client")?.methods.get(name)?.returning?.type ?? { k: "unknown" };
        } else if (recv.kind === "builder" || recv.kind === "builder-class") {
          type = name === "stringify" ? { k: "string" } : { k: "ref", to: "z2ui5_cl_ui5_view_builder" };
        } else type = { k: "unknown" };
      }
    }
    return type ?? { k: "unknown" };
  }
}

module.exports = { abap2js, library, Abap2jsError };
