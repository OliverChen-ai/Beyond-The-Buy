import { bar, account } from "./bar.mjs";
const guest = location.pathname === "/before.html";
let user;
try {
  user = await account();
  bar(
    user,
    user
      ? await fetch("/api/profile", {
          headers: { "X-Expected-User-ID": user.id },
        }).then((r) => r.json())
      : {},
  );
} catch {
  bar(null);
}
if (guest) {
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cloud]");
    if (!b) return;
    if (!user) {
      location.assign("/auth/login?returnTo=%2Fbefore.html");
      return;
    }
    b.disabled = true;
    try {
      const r = await fetch("/api/wishes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Expected-User-ID": user.id,
        },
        body: JSON.stringify({
          gameTitle: b.dataset.title,
          cheapSharkGameId: b.dataset.cloud,
        }),
      });
      if (!r.ok) throw Error((await r.json()).error);
      const a = document.createElement("a");
      a.href = "/#wishlist";
      a.textContent = "✓ View wishlist";
      b.replaceWith(a);
    } catch (err) {
      b.disabled = false;
      alert(err.message);
    }
  });
}
addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
function markSection() {
  const links = document.querySelectorAll(".section-menu a");
  const active =
    Array.from(links).find((a) => a.getAttribute("href") === location.hash) ||
    links[0];
  for (const a of links) {
    if (a === active) a.setAttribute("aria-current", "location");
    else a.removeAttribute("aria-current");
  }
}
markSection();
addEventListener("hashchange", markSection);
