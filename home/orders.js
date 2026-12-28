const steps = [
  ["Find open orders", "Ask the agent to find open orders above €10,000.", "Filter orders", "Agent"],
  ["Three matches", "The agent selects Workstations and asks to start approval. The order is still open.", "Review handover", "Agent"],
  ["Review order", "You have the draft. Check supplier 1000001 and the amount before submitting.", "Request approval", "Human"],
  ["Pending approval", "The request is recorded. You can approve this demo order or reset the example.", "Approve order", "Human"],
  ["Decision recorded", "Audit log · Agent handed over → You requested approval → You approved.", "Try again", "Audit"]
];
const rows = [["Workstations","€18,240"],["Warehouse scanners","€12,450"],["Docking stations","€11,600"],["Labels","€490"]];
let step = 0;
const el = id => document.getElementById(id);
function render() {
  const [title,note,action,actor] = steps[step];
  el("role").textContent = actor+" / 0"+(step+1);
  el("summary").textContent = title;
  el("note").textContent = note;
  el("advance").textContent = action;
  const data = step<2 ? rows.slice(0,4-step) : [rows[0],["Supplier","1000001"],["Status",["Open","Pending","Approved"][step-2]]];
  el("orders").replaceChildren(...data.map(([label,value])=>{
    const row=document.createElement("div");
    row.className="row";
    row.textContent=label;
    const amount=document.createElement("b");
    amount.textContent=value;
    row.append(amount);
    return row;
  }));
}
el("advance").onclick=()=>{step=(step+1)%steps.length;render();};
el("reset").onclick=()=>{step=0;render();};
render();
