# From a working example to deployment

## Run the first event

Open [sample 494](site:samples/#494) in the gallery and choose **Run**. What
runs is the sample's ABAP original in abap2UI5's browser playground — the
framework itself, transpiled, in the page. Enter a name and press the button.
**JavaScript** and **Compare** show the cap2UI5 app, translated from that
class line for line, beside it.

To run the JavaScript app, choose **Download ZIP** and unpack it into an empty
directory: a CAP project with the plugin as its dependency and the sample in
`srv/apps/`. From the directory containing `package.json` run

```sh
npm install
npm start
```

Open the app link in the project's README and sign in as `alice` with an empty
password. Repeat the input with a different name. Change the message in the
handler under `srv/apps/`, restart CAP and confirm the new message. Run the
[quickstart](./getting-started) for a project built from scratch.

## Follow state across processes

<figure class="roundtrip" aria-label="Browser and agent share a CAP backend">
  <div><strong>UI5 browser</strong> · events and bound values<br><strong>Agent</strong> · MCP tools with the caller's identity</div>
  <span>↓ Authentication and authorization</span>
  <div><strong>CAP instance</strong> · admission queue → application handler → runtime</div>
  <span>↕ Tenant database and owner check</span>
  <div><strong>Shared persistence</strong> · drafts, business records and agent audit log</div>
</figure>

Run [the stack workshops](https://github.com/cap2UI5/cap2UI5/blob/main/examples/stack/WORKSHOPS.md)
to test a human approval and inspect the audit trail. Use sticky routing
for stateful ABAP sessions. For stateless apps, check that a second
instance can continue the draft against the same database.

## Rehearse a deployment

The downloaded project has no cloud bindings. The reference for a deployment
is [`examples/stack`](https://github.com/cap2UI5/cap2UI5/tree/main/examples/stack),
a workspace of the cap2UI5 repository:

```sh
git clone https://github.com/cap2UI5/cap2UI5.git
cd cap2UI5
```

Fill `runtime/` and install as the repository's
[README](https://github.com/cap2UI5/cap2UI5#this-repository) says — the
workspace runs on a runtime it assembles, not on one from npm — then:

```sh
cd examples/stack
npm test
npm run test:deployment
```

Inspect the generated HANA artifacts and the router destination. Review
[deployment](../reference/deployment) before choosing an identity provider.
The local rehearsal makes no cloud changes. Validate service bindings,
role assignments and routing in a dedicated test space before rollout.
