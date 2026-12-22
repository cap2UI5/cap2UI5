// Shared by create-cap2ui5 and the installed cap2ui5 command.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const versions = { "cds-plugin":"0.11.0", agent:"0.11.0", abap2js:"0.11.0", samples:"0.5.3" };
const save = (file, obj) => fs.writeFileSync(file, JSON.stringify(obj, null, 2)+"\n");
const load = file => JSON.parse(fs.readFileSync(file,"utf8"));
function app(name, book, esm) {
  if (!/^[a-z][a-z0-9_]*$/i.test(name)) throw Error("Use an app identifier starting with a letter");
  const title = book ? "Bookshop" : name;
  return (esm ? 'import { defineScreen } from "@cap2ui5/cds-plugin";' : 'const { defineScreen } = require("@cap2ui5/cds-plugin");') + `
defineScreen("${name.toUpperCase()}", {
  state: () => ({ value: "${book ? 'Jane Eyre' : 'Hello'}", count: 0 }),
  view: ({ client }) => \`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">
    <Page title="${title}"><VBox class="sapUiSmallMargin">
      <Title text="\${client._bind('value')}"/>
      <Button text="${book?'Next book':'Count'}" press="\${client._event('NEXT')}"/>
      <Text text="\${client._bind('count')}"/>
    </VBox></Page></mvc:View>\`,
  events: { NEXT({ state }) {
    state.count++;${book?'\n    state.value = ["Jane Eyre", "The Raven", "Emma"][state.count % 3];':''}
  } }
});
`;
}

function collection(editable) {
  return `import { defineScreen } from "@cap2ui5/cds-plugin";
defineScreen("HELLO", {
  state: () => ({ records: [{ id: 1, title: "Berlin" }, { id: 2, title: "London" }], next: 3, selected: 1, title: "Berlin" }),
  view: ({ client }) => \`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">
    <Page title="Cities"><VBox class="sapUiSmallMargin">
      <List items="\${client._bind('records')}">
        <StandardListItem title="{TITLE}" type="Navigation" press="\${client._event({val:"OPEN",arg:"\${ID}"})}"/>
      </List>
      <Title text="\${client._bind('title')}"/>
${editable ? `      <Input value="\${client._bind('title')}"/>
      <Button text="New" press="\${client._event('NEW')}"/>
      <Button text="Save" press="\${client._event('SAVE')}"/>
      <Button text="Delete" press="\${client._event('DELETE')}"/>
` : ""}    </VBox></Page></mvc:View>\`,
  events: {
    OPEN({state,client}) {
      const row = state.records.find(r => r.id === Number(client.get_event_arg()));
      if (row) { state.selected = row.id; state.title = row.title; }
    },
${editable ? `    NEW({state}) { state.selected = 0; state.title = ""; },
    SAVE({state}) {
      if (!state.title.trim()) return;
      if (!state.selected) state.selected = state.next++;
      state.records = [...state.records.filter(r => r.id !== state.selected), { id:state.selected, title:state.title }];
    },
    DELETE({state}) {
      state.records = state.records.filter(r => r.id !== state.selected);
      state.selected = 0; state.title = "";
    }
` : ""}  }
});
`;
}

function create([name,...flags]) {
  if (flags.includes("--agent-app")) flags.push("--agent","--bookshop");
  const has = flag => flags.includes("--"+flag);
  if (!name || !/^[a-z0-9][a-z0-9_-]*$/.test(name) ||
      flags.some(x=>!["--agent-app","--ts","--crud","--master-detail","--bookshop","--samples","--agent","--translator","--hana","--postgres","--mtx","--cf"].includes(x)) ||
      ["crud","master-detail","bookshop"].filter(has).length > 1 ||
      has("hana") && has("postgres")) throw Error("create <name> [--ts --agent-app|--bookshop|--crud|--master-detail --samples --agent --translator --hana|--postgres --mtx --cf]");
  fs.mkdirSync(name);
  const deps = {"@sap/cds":"^10","@cap-js/sqlite":"^3","@cap2ui5/cds-plugin":versions["cds-plugin"]};
  const dev = {};
  const requires = { db:{ kind:"sqlite",credentials:{url:":memory:"} } };
  const out = file => path.join(name,file);
  if (has("samples")) dev["@cap2ui5/samples"]=versions.samples;
  if (has("translator")) dev["@cap2ui5/abap2js"]=versions.abap2js;
  if (has("agent")) {
    deps["@cap2ui5/agent"]=versions.agent;
    requires.cap2ui5={agent:true};
  }
  if (has("mtx")) {
    deps["@sap/cds-mtxs"]="^4";
    requires["[mtx]"]={multitenancy:true, db:{kind:"sqlite",credentials:{url:"mtx.sqlite"}}};
  }
  if (has("hana") || has("postgres")) {
    const db = has("hana")?"hana":"postgres";
    deps["@cap-js/"+db]="^3";
    requires.db={"[development]":requires.db,"[production]":{kind:db}};
  }
  if (has("cf")) {
    deps["@sap/xssec"]="^4";
    requires["[production]"]={auth:{kind:"xsuaa"}};
    fs.writeFileSync(out("manifest.yml"),"applications:\n  - name: "+name+"\n    services: [replace-auth, replace-db]\n");
  }
  const scripts={start:"cds-serve"};
  if (has("ts")) {
    dev.typescript="^5.9.3";
    scripts.build="tsc"; scripts.prestart="npm run build";
    save(out("tsconfig.json"),{ compilerOptions:{strict:true,target:"ES2022",module:"NodeNext",outDir:"srv/apps",rootDir:"src"},include:["src/*.ts"] });
  }
  save(out("package.json"),{name,private:true,type:"module",scripts,dependencies:deps,devDependencies:dev,cds:{requires}});
  fs.mkdirSync(out("srv/apps"),{recursive:true});
  if (has("ts")) fs.mkdirSync(out("src"));
  fs.writeFileSync(out(has("ts")?"src/hello.ts":"srv/apps/hello.js"),has("crud") || has("master-detail") ? collection(has("crud")) : app("HELLO",has("bookshop"),true));
  fs.writeFileSync(out(".gitignore"),"node_modules/\n*.sqlite*\n.env\n.cdsrc-private.json\n");
  console.log("cd "+name+" && npm install && npm start\nhttp://localhost:4004/rest/root/z2ui5?app_start=HELLO");
  return 0;
}
function command([cmd,kind,arg]) {
  if (cmd==="create") return create([...arguments[0]].slice(1));
  const pkg=load("package.json");
  const deps=[pkg.dependencies,pkg.devDependencies].filter(Boolean);
  if(cmd==="upgrade") {
    for(const d of deps) for(const [key,v] of Object.entries(versions)) {
      if(d["@cap2ui5/"+key]) d["@cap2ui5/"+key]=v;
    }
    save("package.json",pkg);
    console.log("Updated known cap2UI5 dependencies. Run npm install and test before deploying.");
    return 0;
  }
  if(cmd==="add") {
    const ts=fs.existsSync("tsconfig.json") && fs.existsSync("src");
    const dir=kind==="app" && ts?"src":"srv/apps";
    let source, file;
    if(kind==="app") {
      source=app(arg || "",false,ts || pkg.type==="module");
      file=arg.toLowerCase()+(ts?".ts":".js");
    } else if (kind==="sample" && /^\d{3}$/.test(arg)) {
      const root=path.dirname(require.resolve("@cap2ui5/samples/package.json",{paths:[process.cwd()]}));
      file="z2ui5_cl_smp_app_"+arg+".js";
      source=fs.readFileSync(path.join(root,"srv/apps",file),"utf8");
      source=source.replaceAll("Z2UI5_CL_SMP_APP_"+arg,"MY_SAMPLE_"+arg);
      if(pkg.type!=="module") file=file.replace(".js",".mjs");
    } else throw Error("add app <name> or add sample <nnn> (install @cap2ui5/samples first)");
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,file),source,{flag:"wx"});
    console.log(path.join(dir,file));
    return 0;
  }
  if(!["doctor","check"].includes(cmd)) throw Error("Use create, add, upgrade, doctor or check");
  if(Number(process.versions.node.split(".")[0])<22) throw Error("Node 22+ required");
  const report = diagnose(pkg);
  if (kind === "--json") console.log(JSON.stringify(report));
  else {
    console.log("Node",process.versions.node,report.installed);
    for (const error of report.errors) console.error(error);
  }
  if (report.errors.length) return 1;
  if(cmd==="check") {
    if(fs.existsSync("tsconfig.json")) execFileSync("npx",["--no-install","tsc","--noEmit"],{stdio:"inherit"});
    if(fs.existsSync("srv/apps")) for(const file of fs.readdirSync("srv/apps").filter(x=>/\.[cm]?js$/.test(x)))
      execFileSync(process.execPath,["--check",path.join("srv/apps",file)]);
  }
  return 0;
}
// Inspect the application's dependency tree, including nested runtime copies.
function diagnose(pkg, root=process.cwd()) {
  const installed = {}, errors = [];
  const deps = {...pkg.devDependencies,...pkg.dependencies};
  const plugin = "@cap2ui5/cds-plugin";
  function inspect(name, from=root) {
    try {
      const file=require.resolve(name+"/package.json",{paths:[from]});
      const meta=load(file);
      installed[name]=meta.version;
      return {meta,dir:path.dirname(file)};
    } catch {
      errors.push("Missing "+name+". Run npm install and check your dependencies.");
    }
  }
  const cap=inspect("@sap/cds");
  if(cap && parseInt(cap.meta.version,10)<9) errors.push("Upgrade @sap/cds to 9 or later.");
  const found=inspect(plugin);
  if(found) {
    const name="@abap2ui5/node-runtime";
    const runtime=inspect(name,found.dir);
    if(runtime && runtime.meta.version!==found.meta.dependencies[name])
      errors.push("Reinstall "+plugin+" with its pinned runtime "+found.meta.dependencies[name]);
    const semver=require("semver");
    for(const key of ["agent","abap2js","samples"]) {
      const id="@cap2ui5/"+key;
      if(!deps[id] && !(key==="agent" && pkg.cds?.requires?.cap2ui5?.agent)) continue;
      const extension=inspect(id);
      const range=extension?.meta.peerDependencies?.[plugin];
      if(range && !semver.satisfies(found.meta.version,range))
        errors.push(id+" expects "+plugin+" "+range+". Install a compatible version of "+id+".");
    }
  }
  if(!deps[plugin]) errors.push("Declare "+plugin+" in package.json.");
  for(const key of ["queue_timeout","max_in_flight"]) {
    const v=pkg.cds?.requires?.cap2ui5?.[key];
    if(v!==undefined && (!Number.isSafeInteger(v)||v<0 || (key==="queue_timeout" && v>2147483647)))
      errors.push("Check cds.requires.cap2ui5."+key+" in package.json.");
  }
  return {node:process.versions.node,installed,errors};
}
module.exports={ create, command, diagnose };
