export function parseLoad({run,sha,rows}) {
  if(!Number.isSafeInteger(run)||run<1||!/^[a-f0-9]{40}$/.test(sha)||rows.length!==8)
    throw Error("Incomplete load artifact");
  const ordered=[];
  for(const workers of [1,4])for(const users of [1,10,50,100]){
    const row=rows.find(r=>r.workers===workers&&r.users===users);
    if(!row||!/^\d+\.\d+\.\d+$/.test(row.version)||row.version!==rows[0].version||
        !["rps","p95","p99","rssKiB","rounds","delay"].every(k=>Number.isFinite(row[k])&&row[k]>=0)||
        row.rounds!==rows[0].rounds||row.delay!==rows[0].delay||row.p95>row.p99||
        row.requests!==users*row.rounds) throw Error("Invalid load row");
    ordered.push(row);
  }
  return ordered;
}
export async function showLoad(container) {
  const report=await (await fetch("./load.json")).json();
  if(report===null)return;
  const rows=parseLoad(report);
  const title=document.createElement("h3");
  title.textContent="CI measurements · runtime "+rows[0].version;
  const link=document.createElement("a");
  link.href="https://github.com/cap2UI5/cap2UI5/actions/runs/"+report.run;
  link.textContent="Source run · "+report.sha.slice(0,8);
  const table=document.createElement("table");
  const heading=table.createTHead().insertRow();
  for(const name of ["Workers","Users","Req/s","p95 ms","p99 ms","RSS MiB"]){
    const th=document.createElement("th");
    th.scope="col";th.textContent=name;heading.append(th);
  }
  const body=table.createTBody();
  for(const r of rows){
    const tr=body.insertRow();
    for(const n of [r.workers,r.users,r.rps,r.p95,r.p99,Math.round(r.rssKiB/1024)])
      tr.insertCell().textContent=n;
  }
  const note=document.createElement("p");
  note.textContent=rows[0].rounds+" rounds per user, "+rows[0].delay+" ms base delay. RSS sums all server processes at the end of each run.";
  container.replaceChildren(title,link,note,table);
}
