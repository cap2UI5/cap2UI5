#!/usr/bin/env node
const { create } = require("./project.js");
const rl = require("node:readline/promises").createInterface({ input:process.stdin, output:process.stdout });
async function run(){
  const args=process.argv.slice(2);
  if(!args.length){
    args.push(await rl.question("Project name (my-app) ") || "my-app");
    if((await rl.question("Use TypeScript? [Y/n] ")).toLowerCase()!=="n") args.push("--ts");
    const template=(await rl.question("Starter (hello, crud, master-detail, bookshop, agent-app) [hello] ")).trim();
    if(!["","hello","crud","master-detail","bookshop","agent-app"].includes(template)) throw Error("Unknown starter");
    if(template && template!=="hello") args.push("--"+template);
    const db=await rl.question("Production database (sqlite, postgres, hana) [sqlite] ");
    if(!["","sqlite","postgres","hana"].includes(db)) throw Error("Unknown database");
    if(db && db!=="sqlite") args.push("--"+db);
    const features=await rl.question("Features, separated by spaces (samples agent translator mtx cf) ");
    args.push(...features.split(/\s+/).filter(Boolean).map(f=>"--"+f));
  }
  create(args);
}
run().catch(e=>{ console.error(e.message); process.exitCode=1; }).finally(()=>rl.close());
