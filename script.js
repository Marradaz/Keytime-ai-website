
const menuButton = document.querySelector(".menu-toggle");
const nav = document.querySelector(".nav");

menuButton?.addEventListener("click", () => {
  const isOpen = nav.classList.toggle("open");

  menuButton.setAttribute("aria-expanded", String(isOpen));
  menuButton.setAttribute(
    "aria-label",
    isOpen ? "Close navigation" : "Open navigation"
  );
});

nav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    nav.classList.remove("open");

    menuButton?.setAttribute("aria-expanded", "false");
    menuButton?.setAttribute("aria-label", "Open navigation");
  });
});

const yearElement = document.getElementById("year");

if (yearElement) {
  yearElement.textContent = new Date().getFullYear();
}

const waitlistForm = document.getElementById("waitlist-form");
const waitlistStatus = document.getElementById("waitlist-status");
waitlistForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!waitlistForm.reportValidity()) return;
  const submitButton = waitlistForm.querySelector('button[type="submit"]');
  const email = String(new FormData(waitlistForm).get("email") || "").trim();
  if (!email || email.length > 254) return;
  submitButton.disabled = true;
  waitlistStatus.textContent = "Submitting…";
  try {
    const response = await fetch("/api/waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "We couldn't add you right now. Please try again.");
    waitlistStatus.textContent = data.message || "You're on the list. Thank you!";
    waitlistForm.reset();
  } catch (error) {
    waitlistStatus.textContent = error.message || "Something went wrong. Please try again.";
  } finally {
    submitButton.disabled = false;
  }
});
