// The response of one roundtrip, held until its transaction has committed.
//
// The shim and the session layer write into an Answer instead of the express
// response; the route hands it on (writeTo) once the roundtrip's transaction
// has ended. So a browser never sees the answer of a roundtrip whose writes -
// the draft, the app's own rows - were then rolled back, and a draft id it is
// handed names a row that exists.
//
// It carries exactly what the shim (cl_express_icf_shim=>response: append,
// status, send) and hostcore's withSession( ) (statusCode, append, send) use.
class Answer {
  statusCode = 200;
  #headers = [];
  #body;
  #sent = false;

  get headersSent() { return this.#sent; }
  status(code) { this.statusCode = Number(code); return this; }
  append(name, value) { this.#headers.push([String(name), value]); return this; }
  set(name, value) {
    const lower = String(name).toLowerCase();
    this.#headers = this.#headers.filter(([n]) => n.toLowerCase() !== lower);
    return this.append(name, value);
  }
  type(value) { return this.set("Content-Type", value); }
  send(body) {
    if (this.#sent) throw new Error("[cap2ui5] a roundtrip answered twice");
    this.#body = body;
    this.#sent = true;
    return this;
  }
  end(body) { return this.send(body); }

  /** whether the roundtrip failed - nothing it wrote is kept */
  get failed() { return !this.#sent || this.statusCode >= 400; }

  /** the answer, onto the response the route was called with */
  writeTo(res) {
    res.status(this.statusCode);
    for (const [name, value] of this.#headers) res.append(name, value);
    res.send(this.#body ?? "");
  }
}

module.exports = { Answer };
