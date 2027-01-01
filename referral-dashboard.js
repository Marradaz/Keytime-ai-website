const requestForm=document.getElementById("request-form");
const verifyForm=document.getElementById("verify-form");
const emailInput=document.getElementById("dashboard-email");
const codeInput=document.getElementById("dashboard-code");
const status=document.getElementById("dashboard-status");
const results=document.getElementById("dashboard-results");
async function postJson(path,payload){
  const response=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify(payload)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.message||"Request failed. Please try again.");
  return data;
}
async function loadStatistics(){
  const response=await fetch("/api/referral-stats",{credentials:"same-origin",cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.message||"Could not load your statistics.");
  document.getElementById("stat-visits").textContent=Number(data.visits||0).toLocaleString();
  document.getElementById("stat-referrals").textContent=Number(data.successfulReferrals||0).toLocaleString();
  document.getElementById("stat-conversion").textContent=Number(data.conversionRate||0).toFixed(2)+"%";
  document.getElementById("dashboard-access-card").hidden=true;
  results.hidden=false;
}
requestForm.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!requestForm.reportValidity())return;
  const button=requestForm.querySelector("button");button.disabled=true;status.textContent="Sending verification code…";
  try{
    const data=await postJson("/api/referral-access/request",{email:emailInput.value.trim()});
    status.textContent=data.message||"If eligible, a code has been sent.";
    requestForm.hidden=true;verifyForm.hidden=false;codeInput.focus();
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
});
verifyForm.addEventListener("submit",async event=>{
  event.preventDefault();
  if(!verifyForm.reportValidity())return;
  const button=verifyForm.querySelector("button");button.disabled=true;status.textContent="Verifying…";
  try{
    await postJson("/api/referral-access/verify",{email:emailInput.value.trim(),code:codeInput.value.trim()});
    await loadStatistics();status.textContent="";
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
});
async function loadExistingSession(){
  try{await loadStatistics();}
  catch(error){if(!/verify|session/i.test(error.message))status.textContent=error.message;}
}
document.getElementById("dashboard-refresh")?.addEventListener("click",async()=>{
  const button=document.getElementById("dashboard-refresh");button.disabled=true;status.textContent="Refreshing statistics…";
  try{await loadStatistics();status.textContent="Statistics updated.";}
  catch(error){
    status.textContent=error.message;
    if(/verify|session/i.test(error.message)){results.hidden=true;document.getElementById("dashboard-access-card").hidden=false;requestForm.hidden=false;verifyForm.hidden=true;}
  }finally{button.disabled=false;}
});
document.getElementById("dashboard-logout")?.addEventListener("click",async()=>{
  const button=document.getElementById("dashboard-logout");button.disabled=true;
  try{await postJson("/api/referral-access/logout",{});}catch(error){status.textContent=error.message;}
  results.hidden=true;document.getElementById("dashboard-access-card").hidden=false;requestForm.hidden=false;verifyForm.hidden=true;codeInput.value="";emailInput.value="";status.textContent="You have been signed out.";button.disabled=false;
});
loadExistingSession();
