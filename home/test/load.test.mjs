import {test} from "node:test";
import assert from "node:assert/strict";
import {parseLoad} from "../load-report.mjs";
import {readFileSync} from "node:fs";
test("render only complete and comparable load runs",()=>{
  const rows=[1,4].flatMap(workers=>[1,10,50,100].map(users=>({
    workers,users,requests:users*2,rounds:2,delay:20,version:"1.152.0",rssKiB:1024,rps:12,p95:50,p99:80
  })));
  const report={rows,run:1,sha:"a".repeat(40)};
  assert.equal(parseLoad(report).length,8);
  for(const damaged of [{users:42},{version:"other"},{rssKiB:null},{p99:1},{delay:40}]){
    assert.throws(()=>parseLoad({...report,rows:[{...rows[0],...damaged},...rows.slice(1)]}));
  }
  const live=JSON.parse(readFileSync("load.json"));
  if(live)parseLoad(live);
});
