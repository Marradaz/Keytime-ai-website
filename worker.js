const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REFERRAL_RE = /^KT-[A-F0-9]{10}$/;
const json = (body, status = 200) => new Response(JSON.stringify(body), {status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
export default { async fetch(request,env) {
  const url=new URL(request.url);
  if(url.pathname==="/api/waitlist") return request.method==="POST" ? handleWaitlist(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/referral-visit") return request.method==="POST" ? handleReferralVisit(request,env,url) : json({message:"Method not allowed."},405);
  return env.ASSETS.fetch(request);
}};
function sameOrigin(request,url){const origin=request.headers.get("Origin");return !origin||url.origin===origin;}
async function hash(value){const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");}
async function handleWaitlist(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  if(!env.WAITLIST_DB)return json({message:"Waitlist is not configured yet. Please try again later."},503);
  if(!(request.headers.get("Content-Type")||"").toLowerCase().includes("application/json"))return json({message:"Invalid request."},415);
  let payload;try{payload=await request.json();}catch{return json({message:"Invalid request."},400);}
  const email=typeof payload?.email==="string"?payload.email.trim().toLowerCase():"";
  const referralCode=typeof payload?.referralCode==="string"?payload.referralCode.trim().toUpperCase():"";
  if(email.length>254||!EMAIL_RE.test(email))return json({message:"Enter a valid email address."},400);
  if(referralCode&&!REFERRAL_RE.test(referralCode))return json({message:"That referral link is not valid."},400);
  const ip=request.headers.get("CF-Connecting-IP")||"unknown",ipHash=await hash(ip),windowStart=new Date(Date.now()-3600000).toISOString();
  const recent=await env.WAITLIST_DB.prepare("SELECT COUNT(*) AS total FROM waitlist_attempts WHERE ip_hash=? AND created_at>=?").bind(ipHash,windowStart).first();
  if((recent?.total||0)>=5)return json({message:"Too many attempts. Please try again later."},429);
  const now=new Date().toISOString();
  await env.WAITLIST_DB.prepare("DELETE FROM waitlist_attempts WHERE created_at < datetime('now','-1 day')").run();
  await env.WAITLIST_DB.prepare("INSERT INTO waitlist_attempts(ip_hash,created_at) VALUES(?,?)").bind(ipHash,now).run();
  let referrer=null;
  if(referralCode){
    referrer=await env.WAITLIST_DB.prepare("SELECT email FROM waitlist_signups WHERE referral_code=? AND status='active'").bind(referralCode).first();
    if(!referrer)return json({message:"That referral link is no longer valid."},400);
    if(referrer.email.toLowerCase()===email)return json({message:"You cannot use your own referral link."},400);
  }
  const duplicate=await env.WAITLIST_DB.prepare("SELECT 1 AS found FROM waitlist_signups WHERE email=?").bind(email).first();
  if(duplicate)return json({message:"This email is already on the waitlist. Referral credit is only awarded for new signups."});
  const code=await uniqueCode(env.WAITLIST_DB);
  try{
    await env.WAITLIST_DB.prepare("INSERT INTO waitlist_signups(email,created_at,status,referral_code,referred_by) VALUES(?,?,'active',?,?)").bind(email,now,code,referralCode||null).run();
  }catch{return json({message:"We couldn't save your request. Please try again."},500);}
  const referralLink="https://keytimeai.com/?ref="+encodeURIComponent(code);
  const emailSent=await sendReferralEmail(env,email,referralLink,code);
  return json({message:emailSent?"You're on the list. Your referral link has also been sent to your email.":"You're on the list, but we couldn't send your referral email right now. Please keep the link shown below safe.",emailSent,referralCode:code,referralLink},201);
}
async function handleReferralVisit(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  if(!env.WAITLIST_DB)return json({message:"Referral tracking is temporarily unavailable."},503);
  let payload;try{payload=await request.json();}catch{return json({message:"Invalid request."},400);}
  const code=typeof payload?.referralCode==="string"?payload.referralCode.trim().toUpperCase():"";
  if(!REFERRAL_RE.test(code))return json({message:"Invalid referral code."},400);
  const owner=await env.WAITLIST_DB.prepare("SELECT id FROM waitlist_signups WHERE referral_code=? AND status='active'").bind(code).first();
  if(!owner)return json({message:"Referral link not found."},404);
  const ip=request.headers.get("CF-Connecting-IP")||"";
  await env.WAITLIST_DB.prepare("INSERT INTO waitlist_referral_visits(referral_code,ip_hash,created_at) VALUES(?,?,?)").bind(code,ip?await hash(ip):null,new Date().toISOString()).run();
  return json({ok:true},202);
}
async function uniqueCode(db){
  for(let i=0;i<5;i++){
    const bytes=crypto.getRandomValues(new Uint8Array(5));
    const code="KT-"+Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
    const found=await db.prepare("SELECT 1 AS found FROM waitlist_signups WHERE referral_code=?").bind(code).first();
    if(!found)return code;
  }
  throw new Error("Referral code allocation failed.");
}

async function sendReferralEmail(env,email,referralLink,code){
  if(!env.BREVO_API_KEY||!env.BREVO_SENDER_EMAIL)return false;
  const html="<div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#101318'>"+
    "<h1 style='color:#19BFFF'>Welcome to Keytime AI</h1>"+
    "<p>Thank you for joining the Keytime AI waitlist.</p>"+
    "<p>Your personal referral link is ready. Share it with friends who may also want to follow our launch.</p>"+
    "<p><a href='"+referralLink+"' style='display:inline-block;padding:12px 18px;background:#19BFFF;color:#101318;text-decoration:none;font-weight:bold'>Share your referral link</a></p>"+
    "<p style='word-break:break-all'>"+referralLink+"</p>"+
    "<p>Your referral code: <strong>"+code+"</strong></p>"+
    "<p>Keep this email safe. We do not offer a separate referral-link recovery service.</p><p>— Keytime AI</p></div>";
  try{
    const response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"accept":"application/json","api-key":env.BREVO_API_KEY,"content-type":"application/json"},body:JSON.stringify({sender:{name:"Keytime AI",email:env.BREVO_SENDER_EMAIL},to:[{email}],subject:"Your Keytime AI referral link",htmlContent:html,textContent:"Thank you for joining the Keytime AI waitlist. Your referral link: "+referralLink+". Keep this email safe; we do not offer a separate referral-link recovery service."})});
    if(!response.ok){const detail=(await response.text()).slice(0,300);console.error("Brevo referral email rejected:",response.status,detail);return false;}
    return true;
  }catch(error){console.error("Brevo referral email request failed:",String(error).slice(0,200));return false;}
}
