export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const avatars = {
  Cat: "🐱",
  Fox: "🦊",
  Bear: "🐻",
  Rabbit: "🐰",
  Panda: "🐼",
  Frog: "🐸",
};
export const login = "/auth/login?returnTo=%2F";
// The logout link navigates through Auth0 and back to this site. A click
// is not proof of sign-out. Wait for the next page's /api/me response.
const pendingLogout = "beyond-the-buy:logout-pending";
let accountChannel;
try {
  accountChannel = new BroadcastChannel("beyond-the-buy-account");
  accountChannel.onmessage = ({ data }) => {
    if (data !== "session-changed") return;
    // A reload of the private journal would start a new sign-in.
    if (location.pathname.startsWith("/after-you-buy/")) location.replace("/");
    else location.reload();
  };
} catch {
  // Browsers without BroadcastChannel still support normal sign-out.
}

function checkLogoutReturn() {
  try {
    const pending = sessionStorage.getItem(pendingLogout) === "1";
    sessionStorage.removeItem(pendingLogout);
    return pending;
  } catch {
    return false;
  }
}

const returningFromLogout = checkLogoutReturn();
let sentLogout = false;
export async function account() {
  const r = await fetch("/api/me", { cache: "no-store" });
  if (r.status === 401) {
    if (returningFromLogout && !sentLogout) {
      sentLogout = true;
      // Send and listen on the same instance so this page never reloads itself.
      accountChannel?.postMessage("session-changed");
    }
    return null;
  }
  if (!r.ok) throw Error("Account unavailable. Please refresh.");
  return (await r.json()).user;
}
export function bar(user, p = {}) {
  const path = location.pathname.replace(/index\.html$/, "");
  const [first, middle, icon] =
    path === "/before.html"
      ? ["before", "you", "/assets/pixel-cat.svg"]
      : path === "/after-you-buy/"
        ? ["after", "you", "/after-you-buy/after-logo.svg"]
        : ["beyond", "the", "/assets/beyond.png"];
  document.querySelector("#topbar").innerHTML =
    `<div class="bt"><a class="word" href="/" aria-label="Home"><img width="36" height="36" src="${icon}" alt="">${first}<span>${middle}</span>buy<b>.</b></a>
<nav aria-label="Game tools">${[
      ["/before.html", "Before You Buy"],
      ["/after-you-buy/", "After You Buy"],
      ["/", "Beyond the Buy"],
    ]
      .map(
        ([url, label]) =>
          `<a href="${url}" ${url === path ? 'aria-current="page"' : ""}>${label}</a>`,
      )
      .join("")}</nav>
${user ? `<details><summary aria-label="Account menu">${face(p.avatar)} <span>${esc(p.nickname || "My account")}</span> ▾</summary><div><a href="/#profile">Edit profile</a><a href="/#wishlist">Wishlist</a><a href="/auth/logout">Sign out</a></div></details>` : `<a class="enter" href="${login}">Sign in →</a>`}</div>`;
}
document.addEventListener("click", (e) => {
  const d = document.querySelector("#topbar details");
  if (d && !e.target.closest("#topbar summary")) d.open = false;
  if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey ||
      e.shiftKey || e.altKey || !e.target.closest('a[href="/auth/logout"]')) return;
  try {
    sessionStorage.setItem(pendingLogout, "1");
  } catch {
    // Storage restrictions must not block the normal /auth/logout link.
  }
});

export function face(value) {
  return typeof value === "string" &&
    value.startsWith("data:image/jpeg;base64,")
    ? `<img class="user-photo" alt="" src="${esc(value)}">`
    : avatars[value] || avatars.Cat;
}
