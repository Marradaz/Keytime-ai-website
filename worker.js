const EMAIL_RE = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  }
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/waitlist") {
      if (request.method !== "POST") {
        return json({ message: "Method not allowed." }, 405);
      }
      return handleWaitlist(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};

async function handleWaitlist(request, env) {
  const origin = request.headers.get("Origin");
  if (origin && new URL(request.url).origin !== origin) {
    return json({ message: "Request origin not allowed." }, 403);
  }

  if (!env.WAITLIST_DB) {
    return json({ message: "Waitlist is not configured yet. Please try again later." }, 503);
  }

  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json({ message: "Invalid request." }, 415);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ message: "Invalid request." }, 400);
  }

  const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return json({ message: "Enter a valid email address." }, 400);
  }

  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ipHash = await hashIp(ip);
  const windowStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const recent = await env.WAITLIST_DB.prepare(
    "SELECT COUNT(*) AS total FROM waitlist_attempts WHERE ip_hash = ? AND created_at >= ?"
  ).bind(ipHash, windowStart).first();

  if ((recent?.total || 0) >= 5) {
    return json({ message: "Too many attempts. Please try again later." }, 429);
  }

  const now = new Date().toISOString();
  await env.WAITLIST_DB.prepare(
    "DELETE FROM waitlist_attempts WHERE created_at < datetime('now', '-1 day')"
  ).run();
  await env.WAITLIST_DB.prepare(
    "INSERT INTO waitlist_attempts (ip_hash, created_at) VALUES (?, ?)"
  ).bind(ipHash, now).run();

  try {
    await env.WAITLIST_DB.prepare(
      "INSERT INTO waitlist_signups (email, created_at, status) VALUES (?, ?, 'active')"
    ).bind(email, now).run();
  } catch (error) {
    if (String(error?.message || "").toLowerCase().includes("unique")) {
      return json({ message: "This email is already on the waitlist. Thank you!" });
    }
    return json({ message: "We couldn't save your request. Please try again." }, 500);
  }

  return json({ message: "You're on the waitlist. Thank you!" }, 201);
}

async function hashIp(ip) {
  const bytes = new TextEncoder().encode(ip || "unknown");
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}
