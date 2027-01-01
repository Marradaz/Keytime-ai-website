const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REFERRAL_RE = /^KT-[A-F0-9]{10}$/;
const json = (body, status = 200) => new Response(JSON.stringify(body), {status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
export default { async fetch(request,env) {
  const url=new URL(request.url);
  if(url.pathname==="/api/waitlist") return request.method==="POST" ? handleWaitlist(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/referral-visit") return request.method==="POST" ? handleReferralVisit(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/referral-access/request") return request.method==="POST" ? requestReferralAccess(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/referral-access/verify") return request.method==="POST" ? verifyReferralAccess(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/referral-stats") return request.method==="GET" ? referralStats(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/referral-leaderboard") return request.method==="GET" ? referralLeaderboard(env) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/referral-access/logout") return request.method==="POST" ? logoutReferral(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/admin/access/request") return request.method==="POST" ? requestAdminAccess(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/admin/access/verify") return request.method==="POST" ? verifyAdminAccess(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/admin/overview") return request.method==="GET" ? adminOverview(request,env,url) : json({message:"Method not allowed."},405);
  if(url.pathname==="/api/admin/logout") return request.method==="POST" ? logoutAdmin(request,env,url) : json({message:"Method not allowed."},405);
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
  const referralLink=new URL("/?ref="+encodeURIComponent(code),url.origin).toString();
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
  const dashboardUrl=new URL("/referrals.html",referralLink).toString();
  const html="<div style='font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#101318'>"+
    "<h1 style='color:#19BFFF'>Welcome to Keytime AI</h1>"+
    "<p>Thank you for joining the Keytime AI waitlist.</p>"+
    "<p>Your personal referral link is ready. Share it with friends who may also want to follow our launch.</p>"+
    "<p><a href='"+referralLink+"' style='display:inline-block;padding:12px 18px;background:#19BFFF;color:#101318;text-decoration:none;font-weight:bold'>Share your referral link</a></p>"+
    "<p style='word-break:break-all'>"+referralLink+"</p>"+
    "<p>Your referral code: <strong>"+code+"</strong></p>"+
    "<p><a href='"+dashboardUrl+"'>View your referral statistics</a></p>"+
    "<p>Keep this email safe. We do not offer a separate referral-link recovery service.</p><p>— Keytime AI</p></div>";
  try{
    const response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"accept":"application/json","api-key":env.BREVO_API_KEY,"content-type":"application/json"},body:JSON.stringify({sender:{name:"Keytime AI",email:env.BREVO_SENDER_EMAIL},to:[{email}],subject:"Your Keytime AI referral link",htmlContent:html,textContent:"Thank you for joining the Keytime AI waitlist. Your referral link: "+referralLink+". View referral statistics: "+dashboardUrl+". Keep this email safe; we do not offer a separate referral-link recovery service."})});
    if(!response.ok){const detail=(await response.text()).slice(0,300);console.error("Brevo referral email rejected:",response.status,detail);return false;}
    return true;
  }catch(error){console.error("Brevo referral email request failed:",String(error).slice(0,200));return false;}
}


const OTP_TTL_MS=10*60*1000;
const SESSION_TTL_MS=15*60*1000;
function cookieValue(request,name){
  const raw=request.headers.get("Cookie")||"";
  const item=raw.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));
  return item?decodeURIComponent(item.slice(name.length+1)):"";
}
async function sendBrevoMessage(env,email,subject,html,textBody){
  if(!env.BREVO_API_KEY||!env.BREVO_SENDER_EMAIL)return false;
  try{
    const response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"accept":"application/json","api-key":env.BREVO_API_KEY,"content-type":"application/json"},body:JSON.stringify({sender:{name:"Keytime AI",email:env.BREVO_SENDER_EMAIL},to:[{email}],subject,htmlContent:html,textContent:textBody})});
    if(!response.ok){console.error("Brevo message rejected:",response.status,(await response.text()).slice(0,200));return false;}
    return true;
  }catch(error){console.error("Brevo message request failed:",String(error).slice(0,160));return false;}
}
async function requestReferralAccess(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  if(!env.WAITLIST_DB)return json({message:"Referral dashboard is unavailable."},503);
  let body;try{body=await request.json();}catch{return json({message:"Invalid request."},400);}
  const email=typeof body?.email==="string"?body.email.trim().toLowerCase():"";
  if(email.length>254||!EMAIL_RE.test(email))return json({message:"Enter a valid email address."},400);
  // Fail before creating an OTP record if the Worker cannot send email.
  if(typeof env.BREVO_API_KEY!=="string"||!env.BREVO_API_KEY.trim()||typeof env.BREVO_SENDER_EMAIL!=="string"||!EMAIL_RE.test(env.BREVO_SENDER_EMAIL.trim())){
    console.error("Referral verification unavailable: Brevo API key or valid sender email is not configured.");
    return json({message:"Email verification is temporarily unavailable. Please try again later."},503);
  }
  const ip=request.headers.get("CF-Connecting-IP")||"unknown";
  const ipHash=await hash(ip),emailHash=await hash(env.BREVO_API_KEY+":"+email);
  const since=new Date(Date.now()-3600000).toISOString();
  const limits=await env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM referral_access_codes WHERE (ip_hash=? OR email_hash=?) AND created_at>=?").bind(ipHash,emailHash,since).first();
  if((limits?.n||0)>=5)return json({message:"Too many verification requests. Please try again later."},429);
  const owner=await env.WAITLIST_DB.prepare("SELECT id FROM waitlist_signups WHERE email=? AND status='active'").bind(email).first();
  if(owner){
    const bytes=crypto.getRandomValues(new Uint8Array(4));
    const otp=String(((bytes[0]<<24)|(bytes[1]<<16)|(bytes[2]<<8)|bytes[3])>>>0).slice(-6).padStart(6,"0");
    const otpHash=await hash(env.BREVO_API_KEY+":"+email+":"+otp);
    const now=new Date();
    const expires=new Date(now.getTime()+OTP_TTL_MS).toISOString();
    await env.WAITLIST_DB.prepare("UPDATE referral_access_codes SET used_at=? WHERE email_hash=? AND used_at IS NULL").bind(now.toISOString(),emailHash).run();
    await env.WAITLIST_DB.prepare("INSERT INTO referral_access_codes(email_hash,otp_hash,ip_hash,created_at,expires_at,attempts) VALUES(?,?,?,?,?,0)").bind(emailHash,otpHash,ipHash,now.toISOString(),expires).run();
    const html="<div style='font-family:Arial,sans-serif;color:#101318'><h2>Keytime AI referral dashboard</h2><p>Use this one-time code to view your referral statistics:</p><p style='font-size:28px;font-weight:bold;letter-spacing:6px'>"+otp+"</p><p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p></div>";
    const sent=await sendBrevoMessage(env,email,"Your Keytime AI dashboard verification code",html,"Your Keytime AI verification code is "+otp+". It expires in 10 minutes.");
    if(!sent){
      // Keep the request in the rate-limit history, but invalidate its OTP immediately.
      await env.WAITLIST_DB.prepare("UPDATE referral_access_codes SET used_at=?,attempts=5 WHERE email_hash=? AND otp_hash=? AND used_at IS NULL").bind(new Date().toISOString(),emailHash,otpHash).run();
      console.error("Referral verification email was not accepted by Brevo; the generated code has been invalidated.");
      return json({message:"We couldn't send the verification email. Please check your email settings or try again later."},503);
    }
  }
  return json({message:"If that email belongs to an active waitlist member, a verification code has been sent. Check your inbox."},200);
}
async function verifyReferralAccess(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  let body;try{body=await request.json();}catch{return json({message:"Invalid request."},400);}
  const email=typeof body?.email==="string"?body.email.trim().toLowerCase():"";
  const otp=typeof body?.code==="string"?body.code.trim():"";
  if(!EMAIL_RE.test(email)||!/^[0-9]{6}$/.test(otp))return json({message:"Enter the six-digit code sent to your email."},400);
  const emailHash=await hash(env.BREVO_API_KEY+":"+email),otpHash=await hash(env.BREVO_API_KEY+":"+email+":"+otp),now=new Date().toISOString();
  const record=await env.WAITLIST_DB.prepare("SELECT id FROM referral_access_codes WHERE email_hash=? AND otp_hash=? AND used_at IS NULL AND expires_at>? AND attempts<5 ORDER BY id DESC LIMIT 1").bind(emailHash,otpHash,now).first();
  if(!record){
    await env.WAITLIST_DB.prepare("UPDATE referral_access_codes SET attempts=attempts+1 WHERE email_hash=? AND used_at IS NULL AND expires_at>?").bind(emailHash,now).run();
    return json({message:"That code is invalid or expired. Request a new code and try again."},400);
  }
  await env.WAITLIST_DB.prepare("UPDATE referral_access_codes SET used_at=?,attempts=attempts+1 WHERE id=?").bind(now,record.id).run();
  const owner=await env.WAITLIST_DB.prepare("SELECT id FROM waitlist_signups WHERE email=? AND status='active'").bind(email).first();
  if(!owner)return json({message:"That code is invalid or expired."},400);
  const raw=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
  const tokenHash=await hash(raw),expires=new Date(Date.now()+SESSION_TTL_MS).toISOString();
  await env.WAITLIST_DB.prepare("INSERT INTO referral_access_sessions(signup_id,email_hash,token_hash,created_at,expires_at) VALUES(?,?,?,?,?)").bind(owner.id,emailHash,tokenHash,now,expires).run();
  return new Response(JSON.stringify({ok:true,message:"Email verified."}),{status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Set-Cookie":"kt_referral_session="+encodeURIComponent(raw)+"; Path=/api/referral-stats; HttpOnly; Secure; SameSite=Lax; Max-Age=900"}});
}
async function referralLeaderboard(env){
  if(!env.WAITLIST_DB)return json({message:"Leaderboard is temporarily unavailable."},503);
  try{
    const result=await env.WAITLIST_DB.prepare(
      "SELECT s.email,s.created_at,(SELECT COUNT(*) FROM waitlist_signups r WHERE r.referred_by=s.referral_code AND r.status='active') AS referrals FROM waitlist_signups s WHERE s.status='active' AND s.referral_code IS NOT NULL AND EXISTS (SELECT 1 FROM waitlist_signups r WHERE r.referred_by=s.referral_code AND r.status='active') ORDER BY referrals DESC,s.created_at ASC,s.id ASC LIMIT 10"
    ).all();
    const leaderboard=(result?.results||[]).map((row,index)=>{
      const local=(String(row.email||"").split("@")[0]||"Member").replace(/[^a-zA-Z0-9._-]/g,"");
      const displayName=local.length>2?local.slice(0,2)+"***":local.slice(0,1)+"***";
      return {rank:index+1,displayName,successfulReferrals:Number(row.referrals)||0};
    });
    return json({leaderboard});
  }catch(error){
    return json({message:"Leaderboard is temporarily unavailable."},503);
  }
}

async function referralStats(request,env,url){
  if(!env.WAITLIST_DB)return json({message:"Referral dashboard is unavailable."},503);
  const token=cookieValue(request,"kt_referral_session");
  if(!token)return json({message:"Please verify your email to continue."},401);
  const tokenHash=await hash(token),now=new Date().toISOString();
  const session=await env.WAITLIST_DB.prepare("SELECT signup_id FROM referral_access_sessions WHERE token_hash=? AND expires_at>?").bind(tokenHash,now).first();
  if(!session)return json({message:"Your verification session has expired. Please verify your email again."},401);
  const row=await env.WAITLIST_DB.prepare("SELECT id,referral_code FROM waitlist_signups WHERE id=? AND status='active'").bind(session.signup_id).first();
  if(!row)return json({message:"Could not load referral statistics."},404);
  const [visits,referrals]=await Promise.all([
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS total FROM waitlist_referral_visits WHERE referral_code=?").bind(row.referral_code).first(),
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS total FROM waitlist_signups WHERE referred_by=? AND status='active'").bind(row.referral_code).first()
  ]);
  return json({visits:visits?.total||0,successfulReferrals:referrals?.total||0,conversionRate:(visits?.total||0)?Math.round((referrals?.total||0)/(visits.total)*10000)/100:0,referralLink:url.origin+"/?ref="+encodeURIComponent(row.referral_code)});
}

async function logoutReferral(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  const token=cookieValue(request,"kt_referral_session");
  if(token&&env.WAITLIST_DB)await env.WAITLIST_DB.prepare("DELETE FROM referral_access_sessions WHERE token_hash=?").bind(await hash(token)).run();
  return new Response(JSON.stringify({ok:true}),{status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Set-Cookie":"kt_referral_session=; Path=/api/referral-stats; HttpOnly; Secure; SameSite=Lax; Max-Age=0"}});
}

const ADMIN_EMAIL="hello@keytimeai.com";
const ADMIN_OTP_TTL_MS=10*60*1000;
const ADMIN_SESSION_TTL_MS=30*60*1000;
async function requestAdminAccess(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  if(!env.WAITLIST_DB||!env.BREVO_API_KEY||!env.BREVO_SENDER_EMAIL)return json({message:"Administrator verification is temporarily unavailable."},503);
  const ip=request.headers.get("CF-Connecting-IP")||"unknown",ipHash=await hash(ip);
  const since=new Date(Date.now()-3600000).toISOString();
  const count=await env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM admin_access_codes WHERE ip_hash=? AND created_at>=?").bind(ipHash,since).first();
  if((count?.n||0)>=3)return json({message:"Too many administrator code requests. Please try again later."},429);
  const bytes=crypto.getRandomValues(new Uint8Array(4));
  const otp=String((((bytes[0]<<24)|(bytes[1]<<16)|(bytes[2]<<8)|bytes[3])>>>0)%1000000).padStart(6,"0");
  const now=new Date(),created=now.toISOString(),expires=new Date(now.getTime()+ADMIN_OTP_TTL_MS).toISOString();
  const otpHash=await hash(env.BREVO_API_KEY+":admin:"+otp);
  await env.WAITLIST_DB.prepare("UPDATE admin_access_codes SET used_at=? WHERE used_at IS NULL").bind(created).run();
  await env.WAITLIST_DB.prepare("INSERT INTO admin_access_codes(otp_hash,ip_hash,created_at,expires_at,attempts) VALUES(?,?,?,?,0)").bind(otpHash,ipHash,created,expires).run();
  const html="<div style='font-family:Arial,sans-serif;color:#101318'><h2>Keytime AI administrator access</h2><p>Your administrator verification code is:</p><p style='font-size:30px;font-weight:bold;letter-spacing:7px'>"+otp+"</p><p>This code expires in 10 minutes. If you did not request administrator access, ignore this email.</p></div>";
  const sent=await sendBrevoMessage(env,ADMIN_EMAIL,"Keytime AI administrator verification code",html,"Your Keytime AI administrator verification code is "+otp+". It expires in 10 minutes.");
  if(!sent){
    await env.WAITLIST_DB.prepare("UPDATE admin_access_codes SET used_at=?,attempts=5 WHERE otp_hash=? AND used_at IS NULL").bind(new Date().toISOString(),otpHash).run();
    return json({message:"We couldn't send the administrator code. Please try again later."},503);
  }
  return json({message:"A verification code has been sent to the authorised company email address."});
}
async function verifyAdminAccess(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  if(!env.WAITLIST_DB||!env.BREVO_API_KEY)return json({message:"Administrator verification is unavailable."},503);
  let body;try{body=await request.json();}catch{return json({message:"Invalid request."},400);}
  const otp=typeof body?.code==="string"?body.code.trim():"";
  if(!/^[0-9]{6}$/.test(otp))return json({message:"Enter the six-digit code sent to the administrator email."},400);
  const otpHash=await hash(env.BREVO_API_KEY+":admin:"+otp),now=new Date().toISOString();
  const record=await env.WAITLIST_DB.prepare("SELECT id FROM admin_access_codes WHERE otp_hash=? AND used_at IS NULL AND expires_at>? AND attempts<5 ORDER BY id DESC LIMIT 1").bind(otpHash,now).first();
  if(!record){
    await env.WAITLIST_DB.prepare("UPDATE admin_access_codes SET attempts=attempts+1 WHERE used_at IS NULL AND expires_at>?").bind(now).run();
    return json({message:"That administrator code is invalid or expired. Request a new code."},400);
  }
  await env.WAITLIST_DB.prepare("UPDATE admin_access_codes SET used_at=?,attempts=attempts+1 WHERE id=?").bind(now,record.id).run();
  const raw=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
  const tokenHash=await hash(raw),expires=new Date(Date.now()+ADMIN_SESSION_TTL_MS).toISOString();
  await env.WAITLIST_DB.prepare("INSERT INTO admin_access_sessions(token_hash,created_at,expires_at) VALUES(?,?,?)").bind(tokenHash,now,expires).run();
  return new Response(JSON.stringify({ok:true,message:"Administrator access verified."}),{status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Set-Cookie":"kt_admin_session="+encodeURIComponent(raw)+"; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=1800"}});
}
async function requireAdmin(request,env){
  const token=cookieValue(request,"kt_admin_session");
  if(!token||!env.WAITLIST_DB)return false;
  const tokenHash=await hash(token),now=new Date().toISOString();
  const session=await env.WAITLIST_DB.prepare("SELECT id FROM admin_access_sessions WHERE token_hash=? AND expires_at>?").bind(tokenHash,now).first();
  return session||false;
}
async function adminOverview(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  if(!await requireAdmin(request,env))return json({message:"Administrator session expired. Verify your email again."},401);
  const now=new Date(),today=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())).toISOString();
  const week=new Date(now.getTime()-7*86400000).toISOString(),day=new Date(now.getTime()-86400000).toISOString();
  const [total,todayCount,weekCount,visits,referrals,direct,attempts,top,recent]=await Promise.all([
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM waitlist_signups WHERE status='active'").first(),
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM waitlist_signups WHERE status='active' AND created_at>=?").bind(today).first(),
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM waitlist_signups WHERE status='active' AND created_at>=?").bind(week).first(),
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM waitlist_referral_visits").first(),
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM waitlist_signups WHERE status='active' AND referred_by IS NOT NULL").first(),
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM waitlist_signups WHERE status='active' AND referred_by IS NULL").first(),
    env.WAITLIST_DB.prepare("SELECT COUNT(*) AS n FROM waitlist_attempts WHERE created_at>=?").bind(day).first(),
    env.WAITLIST_DB.prepare("SELECT s.email,s.referral_code,(SELECT COUNT(*) FROM waitlist_referral_visits v WHERE v.referral_code=s.referral_code) AS visits,(SELECT COUNT(*) FROM waitlist_signups r WHERE r.referred_by=s.referral_code AND r.status='active') AS referrals FROM waitlist_signups s WHERE s.status='active' AND s.referral_code IS NOT NULL ORDER BY referrals DESC,visits DESC LIMIT 10").all(),
    env.WAITLIST_DB.prepare("SELECT email,created_at,referred_by,status FROM waitlist_signups ORDER BY created_at DESC LIMIT 20").all()
  ]);
  const totalVisits=visits?.n||0,totalReferrals=referrals?.n||0;
  return json({totalMembers:total?.n||0,todaySignups:todayCount?.n||0,weekSignups:weekCount?.n||0,totalVisits,successfulReferrals:totalReferrals,conversionRate:totalVisits?Math.round(totalReferrals/totalVisits*10000)/100:0,directSignups:direct?.n||0,signupAttempts24h:attempts?.n||0,topReferrers:(top?.results||[]).map(x=>({email:x.email,referralCode:x.referral_code,visits:x.visits||0,referrals:x.referrals||0,conversionRate:x.visits?Math.round(x.referrals/x.visits*10000)/100:0})),recentSignups:(recent?.results||[]).map(x=>({email:x.email,createdAt:x.created_at,referredBy:x.referred_by,status:x.status}))});
}
async function logoutAdmin(request,env,url){
  if(!sameOrigin(request,url))return json({message:"Request origin not allowed."},403);
  const token=cookieValue(request,"kt_admin_session");
  if(token&&env.WAITLIST_DB)await env.WAITLIST_DB.prepare("DELETE FROM admin_access_sessions WHERE token_hash=?").bind(await hash(token)).run();
  return new Response(JSON.stringify({ok:true}),{status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Set-Cookie":"kt_admin_session=; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=0"}});
}
