const menuButton = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");

menuButton?.addEventListener("click", () => {
  const isOpen = nav.classList.toggle("open");
  menuButton.setAttribute("aria-expanded", String(isOpen));
  menuButton.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
});

nav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    nav.classList.remove("open");
    menuButton?.setAttribute("aria-expanded", "false");
    menuButton?.setAttribute("aria-label", "Open navigation");
  });
});

const yearElement = document.getElementById("year");
if (yearElement) yearElement.textContent = new Date().getFullYear();

const waitlistForm = document.getElementById("waitlist-form");
const waitlistStatus = document.getElementById("waitlist-status");
const referralPanel = document.getElementById("referral-panel");
const referralLinkInput = document.getElementById("referral-link");
const referralCopyButton = document.getElementById("referral-copy");

const referralCode = new URLSearchParams(window.location.search).get("ref")?.trim().toUpperCase() || "";
if (/^KT-[A-F0-9]{10}$/.test(referralCode)) {
  fetch("/api/referral-visit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ referralCode }),
    keepalive: true
  }).catch(() => {});
}

referralCopyButton?.addEventListener("click", async () => {
  if (!referralLinkInput?.value) return;
  try {
    await navigator.clipboard.writeText(referralLinkInput.value);
    referralCopyButton.textContent = "Copied";
  } catch {
    referralLinkInput.select();
    document.execCommand("copy");
    referralCopyButton.textContent = "Copied";
  }
});


function referralShareUrl(platform) {
  const link = referralLinkInput?.value || "";
  const message = "Join the Keytime AI waitlist: " + link;
  if (!link) return "";
  if (platform === "whatsapp") return "https://wa.me/?text=" + encodeURIComponent(message);
  if (platform === "facebook") return "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(link);
  if (platform === "x") return "https://twitter.com/intent/tweet?text=" + encodeURIComponent("Join the Keytime AI waitlist.") + "&url=" + encodeURIComponent(link);
  if (platform === "email") return "mailto:?subject=" + encodeURIComponent("Join the Keytime AI waitlist") + "&body=" + encodeURIComponent(message);
  return "";
}
function openReferralShare(platform) {
  const target = referralShareUrl(platform);
  if (target) window.open(target, "_blank", "noopener,noreferrer");
}
document.getElementById("referral-whatsapp")?.addEventListener("click", () => openReferralShare("whatsapp"));
document.getElementById("referral-facebook")?.addEventListener("click", () => openReferralShare("facebook"));
document.getElementById("referral-x")?.addEventListener("click", () => openReferralShare("x"));
document.getElementById("referral-email")?.addEventListener("click", () => { const target = referralShareUrl("email"); if (target) window.location.href = target; });
document.getElementById("referral-native")?.addEventListener("click", async () => {
  const link = referralLinkInput?.value || "";
  if (!link) return;
  const shareData = { title: "Keytime AI", text: "Join the Keytime AI waitlist.", url: link };
  if (navigator.share) {
    try { await navigator.share(shareData); } catch (error) { if (error?.name !== "AbortError") waitlistStatus.textContent = "Sharing was unavailable. Use Copy link instead."; }
  } else {
    try { await navigator.clipboard.writeText(link); waitlistStatus.textContent = "Referral link copied. You can paste it into Instagram or another app."; }
    catch { waitlistStatus.textContent = "Use Copy link, then paste your referral link into your preferred app."; }
  }
});

waitlistForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!waitlistForm.reportValidity()) return;
  const submitButton = waitlistForm.querySelector('button[type="submit"]');
  const email = String(new FormData(waitlistForm).get("email") || "").trim();
  if (!email || email.length > 254) return;
  submitButton.disabled = true;
  waitlistStatus.textContent = "Submitting…";
  referralPanel.hidden = true;

  try {
    const response = await fetch("/api/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, referralCode })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "We couldn't add you right now. Please try again.");
    waitlistStatus.textContent = data.message || "You're on the list. Thank you!";
    waitlistForm.reset();
    if (data.referralLink) {
      referralLinkInput.value = data.referralLink;
      referralPanel.hidden = false;
    }
  } catch (error) {
    waitlistStatus.textContent = error.message || "Something went wrong. Please try again.";
  } finally {
    submitButton.disabled = false;
  }
});
