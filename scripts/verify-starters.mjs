// Run from the temporary project parent. Exercise the installed CLI and
// runtime in each generated project without importing workspace dependencies.
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
for(const cwd of ["hello","books","crud","master-detail","agent-app"]){
  const child=spawn("node_modules/.bin/cds-serve",[],{cwd,env:{...process.env,PORT:"0"}});
  let log="";
  for(const stream of [child.stdout,child.stderr])stream.on("data",chunk=>log+=chunk);
  try{
    let port;
    for(let i=0;i<300&&!port&&child.exitCode===null;i++){
      await delay(100);
      port=log.match(/server listening on[^\n]*?:\/\/[^:/\s']+:(\d+)/)?.[1];
    }
    assert.ok(port,cwd+" failed to boot: "+log.slice(-1500));
    const front={ID:"",APP:"HELLO",EVENT:"",T_EVENT_ARG:[],ORIGIN:"http://127.0.0.1",
      PATHNAME:"/rest/root/z2ui5",SEARCH:"?app_start=HELLO",HASH:"",CONFIG:{}};
    const res=await fetch("http://127.0.0.1:"+port+front.PATHNAME,{
      method:"POST",headers:{"Content-Type":"application/json",Authorization:"Basic "+Buffer.from("alice:").toString("base64")},
      body:JSON.stringify({value:{S_FRONT:front,XX:{},MODEL:{}}}),signal:AbortSignal.timeout(30000)
    });
    const text=await res.text();
    assert.equal(res.status,200,cwd+" "+text.slice(0,200));
    assert.ok(JSON.parse(text).S_FRONT?.VIEWS?.MAIN?.XML,cwd);
    console.log("Started",cwd);
  } finally {child.kill();}
}
