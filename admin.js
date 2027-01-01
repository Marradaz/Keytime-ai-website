const access=document.getElementById("admin-access");
const requestForm=document.getElementById("admin-request-form");
const verifyForm=document.getElementById("admin-verify-form");
const codeInput=document.getElementById("admin-code");
const status=document.getElementById("admin-status");
const dataPanel=document.getElementById("admin-data");
async function api(path,method="GET",payload){
 const response=await fetch(path,{method,credentials:"same-origin",cache:"no-store",headers:payload?{"Content-Type":"application/json"}:{},body:payload?JSON.stringify(payload):undefined});
 const body=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(body.message||"Request failed.");
 return body;
}
function cell(value,cls){const td=document.createElement("td");td.textContent=value==null?"—":String(value);if(cls)td.className=cls;return td;}
function dateLabel(value){if(!value)return "—";const date=new Date(value);return Number.isNaN(date.getTime())?value:date.toLocaleString();}
function renderRows(id,rows,columns,empty){const target=document.getElementById(id);target.replaceChildren();if(!rows.length){const tr=document.createElement("tr"),td=cell(empty,"muted");td.colSpan=columns;tr.append(td);target.append(tr);return;}for(const row of rows){const tr=document.createElement("tr");for(const value of row)tr.append(cell(value));target.append(tr);}}
async function loadOverview(){
 const d=await api("/api/admin/overview");
 document.getElementById("a-total").textContent=Number(d.totalMembers||0).toLocaleString();
 document.getElementById("a-today").textContent=Number(d.todaySignups||0).toLocaleString();
 document.getElementById("a-week").textContent=Number(d.weekSignups||0).toLocaleString();
 document.getElementById("a-visits").textContent=Number(d.totalVisits||0).toLocaleString();
 document.getElementById("a-referrals").textContent=Number(d.successfulReferrals||0).toLocaleString();
 document.getElementById("a-rate").textContent=Number(d.conversionRate||0).toFixed(2)+"%";
 document.getElementById("a-unreferred").textContent=Number(d.directSignups||0).toLocaleString();
 document.getElementById("a-attempts").textContent=Number(d.signupAttempts24h||0).toLocaleString();
 renderRows("admin-top-referrers",(d.topReferrers||[]).map((x,i)=>[i+1,x.email,x.referralCode,x.visits,x.referrals,Number(x.conversionRate||0).toFixed(2)+"%"]),6,"No referral activity recorded yet.");
 renderRows("admin-recent-signups",(d.recentSignups||[]).map(x=>[x.email,dateLabel(x.createdAt),x.referredBy||"Direct",x.status]),4,"No registrations found.");
}
requestForm.addEventListener("submit",async e=>{e.preventDefault();const button=requestForm.querySelector("button");button.disabled=true;status.textContent="Requesting administrator code…";try{const d=await api("/api/admin/access/request","POST",{});status.textContent=d.message||"Check the authorised company inbox.";requestForm.hidden=true;verifyForm.hidden=false;codeInput.focus();}catch(err){status.textContent=err.message;}finally{button.disabled=false;}});
verifyForm.addEventListener("submit",async e=>{e.preventDefault();if(!verifyForm.reportValidity())return;const button=verifyForm.querySelector("button");button.disabled=true;status.textContent="Verifying…";try{await api("/api/admin/access/verify","POST",{code:codeInput.value.trim()});await loadOverview();access.hidden=true;dataPanel.hidden=false;}catch(err){status.textContent=err.message;}finally{button.disabled=false;}});
document.getElementById("admin-refresh").addEventListener("click",async()=>{const b=document.getElementById("admin-refresh");b.disabled=true;try{await loadOverview();}catch(e){status.textContent=e.message;}finally{b.disabled=false;}});
document.getElementById("admin-logout").addEventListener("click",()=>{document.cookie="kt_admin_session=; Path=/api/admin; Max-Age=0; Secure; SameSite=Lax";dataPanel.hidden=true;access.hidden=false;requestForm.hidden=false;verifyForm.hidden=true;status.textContent="You have been signed out.";});
(async()=>{try{await loadOverview();access.hidden=true;dataPanel.hidden=false;}catch(e){if(!/verify|session/i.test(e.message))status.textContent=e.message;}})();
