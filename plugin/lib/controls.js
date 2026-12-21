// A small typed surface for everyday sap.m controls. Keep the underlying builder
// for aggregation trees and controls that require a namespace.
function control(parent, name, properties) {
  const child = parent.ele(name);
  for (const [n, value] of Object.entries(properties)) {
    if (value !== undefined) child.a(typeof value === "boolean" ? { n, b: value } : { n, v: value });
  }
  return child;
}
module.exports = { control };
