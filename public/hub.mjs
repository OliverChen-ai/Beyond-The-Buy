import { bar, account, login, esc as e, avatars, face } from "./bar.mjs";
import { dateOf, summary, money, minor, digits } from "./stats.mjs";
const $ = (s) => document.querySelector(s),
  hub = $("#hub"),
  modal = $("#modal");
const now = new Date(),
  year = now.getFullYear(),
  month = now.getMonth(),
  today = [
    year,
    String(month + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const names = ["Worth it", "Somewhat", "Not worth it", "Unsure", "No verdict"];
const colors = ["#265843", "#7ea371", "#cf7447", "#e9b96d", "#dadfd3"];
let user,
  p,
  rows,
  wishes,
  y = year,
  c,
  timeout,
  busy = false;
const option = (value, current, label = value) =>
  `<option value="${e(value)}" ${value === current ? "selected" : ""}>${e(label)}</option>`;
const units = (code) =>
  [
    ...new Set([
      code,
      "CAD",
      "USD",
      "EUR",
      "JPY",
      "CNY",
      "GBP",
      ...Intl.supportedValuesOf("currency"),
    ]),
  ]
    .map((v) => option(v, code))
    .join("");
const cash = (n) => money(n, c);
const notice = (msg) => {
  clearTimeout(timeout);
  $("#notice").textContent = msg;
  timeout = setTimeout(() => ($("#notice").textContent = ""), 4000);
};
async function api(path, method = "GET", data) {
  const r = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    headers: {
      "X-Expected-User-ID": user.id,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  if ([401, 409].includes(r.status)) {
    location.reload();
    throw Error("Sign in again.");
  }
  const value = await r.json();
  if (!r.ok) throw Error(value.error || "Please try again.");
  return value;
}
function welcome() {
  hub.innerHTML = `<section class="hero landing"><div><small>YOUR PERSONAL GAME JOURNAL</small><h1>What happens<br>after you <em>buy?</em></h1><p>Save the games you want, track what you spend and look back on the ones worth playing.</p><div class="actions"><a class="primary" href="${login}">Open my journal →</a><a href="/before.html">Browse deals →</a></div></div><img src="/assets/beyondthebuyhero.png" alt="A calico cat beside a sunset arcade game and an open journal"></section>
 <div class="features">${[
   [
     "Before you buy",
     "Compare PC game prices and save a shortlist to your account.",
     "/before.html",
   ],
   [
     "After you buy",
     "Capture the price, your first impression and how it felt to play.",
     "/after-you-buy/",
   ],
   [
     "Your year in games",
     "Find your favourite, revisit your backlog and print your recap.",
     login,
   ],
 ]
   .map(([a, b, url]) => `<a href="${url}"><h2>${a} →</h2><p>${b}</p></a>`)
   .join("")}</div>`;
}
function line(r) {
  const status = {
    not_started: "Not started",
    playing: "Playing",
    completed: "Completed",
    stopped: "Stopped",
  };
  return `<div class="row"><div><strong>${e(r.gameTitle)}</strong><p>${dateOf(r)} · ${status[r.playStatus]} ${r.hours != null ? " · " + r.hours + " h" : ""}</p></div><div>${r.amountMinor == null ? "No price" : money(r.amountMinor, r.currency)}<p>${r.hours > 0 && r.amountMinor != null ? money(r.amountMinor / r.hours, r.currency) + " / h" : "— / h"}</p></div><a href="/after-you-buy/?edit=${r._id}#journal">Edit →</a></div>`;
}
const empty = (a, b, url = "/after-you-buy/#add-purchase") =>
  `<div class="empty"><img alt="" width="48" src="/assets/pixel-cat.svg"><h3>${a}</h3><a href="${url}">${b} →</a></div>`;
function library() {
  return `<section class="panel"><small>BEFORE YOU BUY</small><h1>My wishlist</h1><p>Save a title here or use + Wishlist when browsing deals. Your list follows your account.</p>
 <form id="wish" class="actions"><input required aria-label="Game title" maxlength="120" name="title" placeholder="Enter a game title"><button class="primary">+ Add game</button><a href="/before.html">Browse deals →</a></form>
 ${wishes.length ? wishes.map((r) => `<div class="row"><div><strong>${e(r.gameTitle)}</strong><p>Saved ${dateOf(r)}</p></div><button data-buy="${r._id}">I bought it →</button><button class="plain" data-remove="${r._id}">Remove</button></div>`).join("") : empty("Room for your next game", "Find a game", "/before.html")}
 <p>Already saved games on this device? Open your <a href="/before.html#saved-games">local plan</a> and choose + Wishlist for each title you want to keep.</p></section>`;
}
function profile() {
  return `<section class="panel narrow"><small>ACCOUNT SETTINGS</small><h1>My profile</h1><form id="settings">
 <label>Nickname<input name="nickname" maxlength="36" value="${e(p.nickname)}" placeholder="How should we greet you?"></label>
 <fieldset class="portrait"><legend>Avatar</legend>
 <input type="hidden" name="avatar" value="${e(p.avatar)}">
 <div class="portrait-row"><div class="portrait-preview">${face(p.avatar)}</div>
 <div><input type="file" id="picture" accept="image/jpeg,image/png,image/webp" hidden>
 <button type="button" id="choose-photo">Upload photo</button>
 <p id="image-status" role="status">JPG, PNG or WebP · Up to 10 MB</p></div></div>
 <div class="animals" aria-label="Choose a preset avatar">${Object.entries(
   avatars,
 )
   .map(
     ([a, v]) =>
       `<button type="button" aria-pressed="${a === p.avatar}" aria-label="${a}" data-animal="${a}">${v}</button>`,
   )
   .join("")}</div></fieldset>
 <label>About me<textarea rows="3" name="bio" maxlength="180">${e(p.bio)}</textarea></label>
 <div class="pair"><label>Preferred currency<select name="currency">${units(p.currency)}</select></label>
 <label>Monthly budget<input name="budget" inputmode="decimal" placeholder="Optional" value="${p.budget === null ? "" : p.budget / 10 ** digits(p.currency)}"></label></div>
 <p>This limit repeats each month. Only purchases in this currency count. Changing currency clears the amount until you enter a new one.</p>
 <button class="primary">Save profile</button> <a href="/">Cancel</a></form></section>`;
}
function budget() {
  const spent = summary(rows, year, p.currency).monthly[month],
    b = p.budget;
  return `<article><div class="split"><h2>${months[month]} budget</h2><a href="#profile">${b == null ? "Set limit" : "Edit"} →</a></div><h3>${money(spent, p.currency)} spent</h3><div class="track"><i style="width:${b ? Math.min(100, (spent / b) * 100) : b === 0 && spent ? 100 : 0}%;background:${b != null && spent > b ? "#c66542" : "#56835c"}"></i></div><p>${b == null ? "Set a monthly limit in your profile." : money(Math.abs(b - spent), p.currency) + (spent > b ? " over" : " left from") + " " + money(b, p.currency) + (b ? " · " + Math.round((spent / b) * 100) + "% used" : "")}</p></article>`;
}
function trend(s) {
  const path = [];
  let sum = 0;
  s.monthly.forEach((v, i) => {
    sum += v;
    path.push([12 + i * 32, 116 - (sum / Math.max(1, s.total)) * 103]);
  });
  return `<svg role="img" aria-label="Cumulative spending from January to December, ${e(cash(s.total))}" viewBox="0 0 376 140"><polygon fill="#e5edda" points="12,116 ${path.join(" ")} 364,116"/><polyline fill="none" stroke="#39684b" stroke-width="3" points="${path.join(" ")}"/>${path.map(([x, z], i) => `<circle cx="${x}" cy="${z}" r="4" fill="#c36c3a"><title>${months[i]} · ${cash(s.monthly.slice(0, i + 1).reduce((a, b) => a + b, 0))}</title></circle><text x="${x}" y="135" text-anchor="middle" fill="#496153" font-size="10">${months[i]}</text>`).join("")}</svg><p>Running total for recorded purchases in ${e(c)}.</p>`;
}
function chart(s) {
  const peak = Math.max(...s.monthly, 1);
  return `<article class="spend"><div class="split"><h2>Monthly spending</h2><b>${cash(s.total)}</b></div><div class="bars">${s.monthly.map((n, i) => `<button data-month="${i}" aria-label="${months[i]} ${cash(n)}"><i style="height:${Math.max(2, (n / peak) * 83)}%"></i>${months[i]}</button>`).join("")}</div><p id="detail">Choose a month to see its total in ${e(c)}.</p></article>`;
}
function verdict(s) {
  let t = 0;
  const stops = s.verdicts
    .map(
      (n, i) =>
        colors[i] +
        " " +
        t +
        "% " +
        (t += (100 * n) / (s.games.length || 1)) +
        "%",
    )
    .join(",");
  return `<article><h2>Was it worth it?</h2><div class="verdict"><div class="ring" style="background:${s.games.length ? "conic-gradient(" + stops + ")" : "#e5ebdf"}"><strong>${s.games.length ? Math.round((s.verdicts[0] * 100) / s.games.length) + "%" : "—"}<small>WORTH IT</small></strong></div><div>${names.map((name, i) => `<div class="key"><i style="background:${colors[i]}"></i>${name}<b>${s.verdicts[i]}</b></div>`).join("")}</div></div></article>`;
}
function reasons(s) {
  return `<article><h2>Why I bought it</h2>${s.tags.map(([a, n]) => `<div class="split">${e(a)}<b>${n}</b></div><div class="track"><i style="width:${(100 * n) / s.games.length}%"></i></div>`).join("")}<p>${s.games.length - s.tags.reduce((sum, v) => sum + v[1], 0)} without a reason tag. <a href="/after-you-buy/#journal">Edit entries →</a></p></article>`;
}
function style(s) {
  return `<article class="style"><small>MY PLAY STYLE · ${y}</small><h2>${s.title}</h2><p>${e(s.note)}</p><details><summary>How this works</summary><p>After three entries, finishing at least half takes priority. Next comes a majority reason tag, then a majority of unplayed purchases. Otherwise you get Explorer. This describes your journal for this year.</p></details></article>`;
}
function highlights(s) {
  if (!s.games.length) return "";
  const favourite = s.games
    .filter((r) => r.hours > 0)
    .sort((a, b) => b.hours - a.hours)[0];
  const peak = Math.max(...s.monthly);
  const first = s.games
    .slice()
    .sort(
      (a, b) =>
        dateOf(a).localeCompare(dateOf(b)) ||
        a.createdAt.localeCompare(b.createdAt),
    )[0];
  const values = [
    ["First purchase", first.gameTitle, dateOf(first)],
    [
      "Most played",
      favourite?.gameTitle || "No hours yet",
      favourite
        ? favourite.hours + " h logged"
        : "Add play time to your journal",
    ],
    [
      "Peak spending",
      peak ? months[s.monthly.indexOf(peak)] + " " + y : "No spend recorded",
      cash(peak),
    ],
  ];
  return `<section class="highlights">${values.map(([label, title, sub]) => `<div><small>${label.toUpperCase()}</small><h3>${e(title)}</h3><span>${e(sub)}</span></div>`).join("")}</section>`;
}
function activity(s) {
  const stages = [
    ["not_started", "Not started"],
    ["playing", "Playing"],
    ["completed", "Completed"],
    ["stopped", "Stopped"],
  ];
  return `<article><h2>Play status</h2>${stages
    .map(([key, label]) => {
      const n = s.games.filter((r) => r.playStatus === key).length;
      return `<div class="split">${label}<b>${n}</b></div><div class="track"><i style="width:${(100 * n) / (s.games.length || 1)}%"></i></div>`;
    })
    .join("")}</article>`;
}
function view() {
  bar(user, p);
  const tab = location.hash.slice(1) || "overview";
  const tabs = [
    ["overview", "Overview"],
    ["wishlist", "Wishlist · " + wishes.length],
    ["backlog", "Backlog"],
    ["wrapped", "Year in games"],
  ];
  const nav = `<div class="tabs">${tabs.map(([id, n]) => `<a href="#${id}" ${id === tab ? 'aria-current="page"' : ""}>${n}</a>`).join("")}</div>`;
  if (tab === "profile" || tab === "wishlist") {
    hub.innerHTML = nav + (tab === "profile" ? profile() : library());
    return;
  }
  const s = summary(rows, y, c),
    g = s.games,
    back = tab === "backlog",
    wrap = tab === "wrapped";
  const years = [
    ...new Set([year, ...rows.map((r) => Number(dateOf(r).slice(0, 4)))]),
  ].sort((a, b) => b - a);
  if (!years.includes(y)) years.push(y);
  const filters = `<div class="filters"><select id="year" aria-label="Report year">${years.map((v) => option(v, y)).join("")}</select><select id="unit" aria-label="Spending currency">${[...new Set([p.currency, ...rows.map((r) => r.currency).filter(Boolean)])].map((v) => option(v, c)).join("")}</select></div>`;
  const name = e(p.nickname || user.name?.split("@")[0] || "player");
  const hero = `<section class="hero ${wrap ? "annual" : ""}"><div><small>${wrap ? "BEYOND THE BUY · ANNUAL RECAP" : "MY GAME SHELF"}</small><h1>${wrap ? name + "’s " + y + " in games" : back ? "Still on the shelf" : (now.getHours() < 12 ? "Good morning" : now.getHours() < 18 ? "Good afternoon" : "Good evening") + ", " + name + "!"}</h1><p>${wrap ? e(s.best ? "Top rated · " + s.best.gameTitle + " (" + s.best.ratingStars + "/5)" : "Rate a game to find your favourite.") : back ? "Games you bought in " + y + " and haven’t started yet." : e(p.bio || "A little space for your games, your spending and your stories.")}</p>
 <div class="actions">${wrap ? '<button class="primary" id="print">Print or save PDF →</button>' : '<a class="primary" href="/after-you-buy/#add-purchase">+ Log a purchase</a><a href="/after-you-buy/#journal">My journal →</a>'}</div></div><img src="/assets/beyondthebuyhero.png" alt="A calico cat beside a sunset arcade game and an open journal"></section>`;
  const unplayed = s.backlog.filter(
    (r) => r.currency === c && r.amountMinor != null,
  );
  const stats = back
    ? [
        ["Not started", s.backlog.length],
        [
          "Unplayed cost",
          cash(unplayed.reduce((n, r) => n + r.amountMinor, 0)),
        ],
        ["Priced in " + c, unplayed.length],
      ]
    : [
        ["Games bought", g.length],
        ["Spent in " + c, cash(s.total)],
        ["Hours logged", +s.hours.toFixed(2)],
        ["Average rating", s.average + " / 5"],
      ];
  const list = back ? s.backlog : g;
  hub.innerHTML =
    nav +
    hero +
    (wrap ? highlights(s) : "") +
    `<div class="split heading"><h2>${back ? "Backlog" : wrap ? "Year in games" : "Your overview"} · ${y}</h2>${filters}</div><div class="stats">${stats.map(([k, v]) => `<div><span>${k}</span><strong>${v}</strong></div>`).join("")}</div>
 <p class="note">Money totals cover ${back ? unplayed.length : s.priced.length} of ${list.length} entries priced in ${e(c)}. Other stats include all currencies. ${list.filter((r) => !r.purchasedOn).length} entries use the date added. Hours and ratings reflect the latest updates for these purchases.</p>
 ${!list.length ? empty(back ? "Your backlog is clear." : "Your first game starts the story.", "Log a purchase") : ""}
 ${back ? "" : `<div class="grid">${chart(s)}${verdict(s)}${activity(s)}<article><h2>Spending to date · ${y}</h2>${trend(s)}</article>${wrap ? "<article><h2>How far you got</h2><h3>" + s.finished + " completed · " + s.backlog.length + " unplayed</h3><p>Across " + g.length + " games bought in " + y + ".</p></article>" : budget()}${style(s)}${reasons(s)}<article><h2>From your shelf</h2><h3>${e(s.best?.gameTitle || "No ratings yet")}</h3><p>${e(s.best?.reflection || "Add a reflection to remember what made your highest-rated game stand out.")}</p><a href="#backlog">${s.backlog.length} waiting to be played →</a></article></div>`}
 ${list.length ? `<article class="records"><h2>${back ? "Up next" : "Cost per hour"}</h2><p>Original price divided by hours played. Add play time to complete missing values.</p>${list.map(line).join("")}</article>` : ""}`;
}
async function refresh() {
  const data = await api("library");
  p = data.settings;
  rows = data.items.filter((x) => !x.wished);
  wishes = data.items.filter((x) => x.wished);
  c ??= p.currency;
  view();
}
function openWish(id, remove) {
  const r = wishes.find((x) => x._id === id);
  modal.innerHTML = `<form id="${remove ? "remove" : "purchase"}" data-id="${id}"><small>${remove ? "REMOVE FROM WISHLIST?" : "MOVE TO MY JOURNAL"}</small><h2>${e(r.gameTitle)}</h2>
 ${
   remove
     ? ""
     : `<label>Purchase date<input name="date" type="date" required value="${today}"></label><div class="pair"><label>Amount paid<input name="amount" inputmode="decimal" placeholder="Optional"></label><label>Currency<select name="currency">${units(p.currency)}</select></label></div>
 <label>Main reason<select name="reason"><option value="">Choose later</option><option>Sale</option><option>Friend</option><option>Impulse</option><option>Planned</option><option>Art &amp; story</option><option>Other</option></select></label><p>This records a past purchase. No payment will be made.</p>`
 }
 <p role="alert"></p><div class="actions"><button class="primary">${remove ? "Remove" : "Save purchase"}</button><button type="button" id="cancel">Cancel</button></div></form>`;
  modal.showModal();
}
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  if (b.id === "print") window.print();
  if (b.id === "cancel") modal.close();
  if (b.dataset.buy || b.dataset.remove)
    openWish(b.dataset.buy || b.dataset.remove, !!b.dataset.remove);
  if (b.dataset.month) {
    const i = +b.dataset.month;
    $("#detail").textContent =
      months[i] + " " + y + " · " + cash(summary(rows, y, c).monthly[i]);
  }
});
function chooseAvatar(form, value) {
  form.elements.avatar.value = value;
  form.querySelector(".portrait-preview").innerHTML = face(value);
  for (const b of form.querySelectorAll("[data-animal]"))
    b.setAttribute("aria-pressed", String(b.dataset.animal === value));
  form.querySelector("#image-status").textContent =
    "Save your profile to apply this avatar.";
}
hub.addEventListener("click", (ev) => {
  const b = ev.target.closest("button");
  if (b?.id === "choose-photo") $("#picture").click();
  if (b?.dataset.animal) chooseAvatar(b.form, b.dataset.animal);
});
hub.addEventListener("change", async (ev) => {
  const input = ev.target;
  if (input.id !== "picture" || !input.files.length) return;
  const file = input.files[0],
    form = input.form,
    status = form.querySelector("#image-status");
  input.value = "";
  const controls = form.querySelectorAll("button");
  controls.forEach((b) => (b.disabled = true));
  try {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 10 * 1024 * 1024
    )
      throw Error("Choose a JPG, PNG or WebP up to 10 MB.");
    status.textContent = "Preparing preview…";
    const url = URL.createObjectURL(file);
    const img = new Image();
    try {
      img.src = url;
      await img.decode();
    } catch {
      throw Error("Could not read this image. Try another photo.");
    } finally {
      URL.revokeObjectURL(url);
    }
    const w = img.naturalWidth,
      h = img.naturalHeight,
      side = Math.min(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fffaf0";
    ctx.fillRect(0, 0, 192, 192);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      img,
      (w - side) / 2,
      (h - side) / 2,
      side,
      side,
      0,
      0,
      192,
      192,
    );
    for (const quality of [0.91, 0.8, 0.65, 0.5, 0.35]) {
      const value = canvas.toDataURL("image/jpeg", quality);
      if (
        value.length <= 28000 &&
        value.startsWith("data:image/jpeg;base64,")
      ) {
        chooseAvatar(form, value);
        return;
      }
    }
    throw Error("Try a smaller or simpler image.");
  } catch (err) {
    status.textContent = err.message;
  } finally {
    controls.forEach((b) => (b.disabled = false));
  }
});
hub.onchange = (ev) => {
  const f = ev.target;
  if (f.id === "year") {
    y = Number(f.value);
    view();
  }
  if (f.id === "unit") {
    c = f.value;
    view();
  }
  if (f.name === "currency") f.form.elements.budget.value = "";
};
document.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (busy) return;
  const f = ev.target,
    d = Object.fromEntries(new FormData(f));
  busy = true;
  try {
    let msg;
    if (f.id === "wish") {
      await api("wishes", "POST", { gameTitle: d.title });
      msg = "On your wishlist.";
    }
    if (f.id === "settings") {
      d.budget = minor(d.budget, d.currency);
      await api("profile", "PUT", d);
      c = d.currency;
      msg = "Profile saved.";
    }
    if (f.id === "remove") {
      await api("wishes/" + f.dataset.id, "DELETE");
      msg = "Removed from your wishlist.";
    }
    if (f.id === "purchase") {
      await api("wishes/" + f.dataset.id, "POST", {
        purchasedOn: d.date,
        currency: d.currency,
        amountMinor: minor(d.amount, d.currency),
        motivation: d.reason,
      });
      y = Number(d.date.slice(0, 4));
      c = d.currency;
      msg = "Moved to your journal.";
    }
    modal.close();
    await refresh();
    if (f.id === "settings" || f.id === "purchase") location.hash = "overview";
    notice(msg);
  } catch (err) {
    if (modal.open)
      modal.querySelector("[role=alert]").textContent = err.message;
    else notice(err.message);
  } finally {
    busy = false;
  }
});
window.onhashchange = () => {
  if (p) view();
  scrollTo(0, 0);
};
document.addEventListener("visibilitychange", async () => {
  if (!document.hidden && user) {
    try {
      const current = await account();
      if (current?.id !== user.id) location.reload();
    } catch {
      location.reload();
    }
  }
});
window.onpageshow = (ev) => {
  if (ev.persisted) location.reload();
};
window.onpagehide = () => {
  hub.replaceChildren();
  modal.replaceChildren();
  $("#topbar").replaceChildren();
};
try {
  user = await account();
  if (user) await refresh();
  else {
    bar(null);
    welcome();
  }
} catch (err) {
  hub.textContent = err.message + " Refresh to try again.";
}
