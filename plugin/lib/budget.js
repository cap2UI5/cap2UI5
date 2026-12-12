// How much a roundtrip may carry, counted in values - not only in bytes.
//
// The framework parses the body into ABAP data before any app runs, and its
// parser's cost grows faster than the body: 50,000 values in an array took
// five seconds, 300,000 in 600 KB took 48 - with the event loop blocked, so
// every request of the process waited, OData included. The byte limit
// (body_parser.limit, 10mb) does not catch that; a count does. JSON.parse
// here costs milliseconds, and a body that is no JSON is left to the
// framework, which answers it as it always did.

/** values in a parsed JSON document - every object, array and scalar - up to max + 1 */
function countValues(doc, max) {
  let n = 0;
  const stack = [doc];
  while (stack.length) {
    const v = stack.pop();
    if (++n > max) return n;
    if (v !== null && typeof v === "object") for (const c of Array.isArray(v) ? v : Object.values(v)) stack.push(c);
  }
  return n;
}

/** why a body with more than `max` values is refused - or null; 0 is no limit */
function overBudget(body, max) {
  if (!max || !Buffer.isBuffer(body) || !body.length) return null;
  let doc;
  try {
    doc = JSON.parse(body.toString("utf8"));
  } catch {
    return null;
  }
  if (countValues(doc, max) <= max) return null;
  return `the roundtrip carries more than ${max} values - cds.requires.cap2ui5.max_values, which keeps one ` +
    "request from holding the process while the framework parses it; bind fewer rows, or raise it";
}

module.exports = { overBudget, countValues };
