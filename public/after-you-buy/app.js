"use strict";
/* After You Buy — Project 3 account-aware journal.
   Purchases load only after the server confirms the current account.
   The server enforces ownership; browser checks also discard stale account responses.
   No external exchange-rate service, game search service, or invented prices are used. */
(() => {
  let preferred = "CAD";
  const today = () =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  const API = "/api/purchases";
  const $ = (selector) => document.querySelector(selector);
  const elements = {
    createForm: $("#purchase-form"),
    createError: $("#create-error"),
    createSuccess: $("#create-success"),
    saveButton: $("#save-button"),
    list: $("#purchase-list"),
    resultCount: $("#journal-count"),
    search: $("#search-purchases"),
    statusFilter: $("#filter-status"),
    refresh: $("#refresh-purchases"),
    editDialog: $("#edit-dialog"),
    editForm: $("#edit-form"),
    editError: $("#edit-error"),
    editSave: $("#edit-save"),
    deleteDialog: $("#delete-dialog"),
    deleteError: $("#delete-error"),
    deleteConfirm: $("#delete-confirm"),
    deleteDescription: $("#delete-description"),
    toast: $("#toast"),
    statCount: $("#stat-count"),
    statPlaying: $("#stat-playing"),
    statRated: $("#stat-rated"),
    accountName: $("#account-name"),
    signOut: $("#sign-out"),
    signIn: $("#sign-in"),
    sessionNotice: $("#session-notice"),
    sessionHeading: $("#session-heading"),
    sessionMessage: $("#session-message"),
    retrySession: $("#retry-session"),
    workspace: $("#journal-workspace"),
    overview: $("#journal-overview"),
    previewNote: $("#preview-storage-note"),
  };
  const state = {
    records: [],
    deleteId: null,
    loading: false,
    storageMode: "checking",
    user: null,
    authStatus: "checking",
    epoch: 0,
    listRequest: 0,
    leaving: false,
  };
  const requests = new Set();
  const statusLabels = {
    not_started: "Not started",
    playing: "Playing",
    completed: "Completed",
    stopped: "Stopped",
  };
  const worthLabels = {
    worth_it: "Worth it",
    somewhat: "Somewhat",
    not_worth_it: "Not worth it",
    not_sure: "Not sure",
  };
  const currencyPriority = [
    "CAD",
    "USD",
    "CNY",
    "JPY",
    "EUR",
    "GBP",
    "AUD",
    "NZD",
    "KRW",
    "TWD",
    "HKD",
    "SGD",
    "INR",
    "BRL",
    "MXN",
    "CHF",
    "SEK",
    "NOK",
    "DKK",
    "PLN",
    "TRY",
    "THB",
    "MYR",
    "PHP",
    "IDR",
    "VND",
    "AED",
    "SAR",
    "ZAR",
    "KWD",
    "BHD",
    "CLP",
  ];
  const escapeHtml = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  const isObjectId = (id) => /^[a-f\d]{24}$/i.test(String(id ?? ""));
  let toastTimeout;

  function accountError(message, code = "STALE_REQUEST") {
    return Object.assign(new Error(message), { code });
  }

  function invalidateRequests() {
    state.epoch += 1;
    state.listRequest += 1;
    for (const request of requests) request.abort();
    requests.clear();
    state.loading = false;
  }

  function isCurrentAccount(epoch) {
    return (
      epoch === state.epoch &&
      state.authStatus === "signed-in" &&
      !state.leaving
    );
  }

  function enableJournal(enabled) {
    for (const form of [elements.createForm, elements.editForm]) {
      for (const control of form.querySelectorAll(
        "input, select, textarea, button",
      ))
        control.disabled = !enabled;
    }
    for (const control of [
      elements.deleteConfirm,
      elements.refresh,
      elements.search,
      elements.statusFilter,
    ]) {
      control.disabled = !enabled;
    }
    elements.saveButton.innerHTML =
      'Save purchase <span aria-hidden="true">→</span>';
    elements.editSave.innerHTML =
      'Save changes <span aria-hidden="true">→</span>';
    elements.deleteConfirm.textContent = "Yes, delete it";
  }

  function hidePersonalViews() {
    elements.workspace.hidden = true;
    elements.overview.hidden = true;
    elements.previewNote.hidden = true;
    document.body.dataset.accountChecking = "true";
    elements.accountName.textContent = "Checking your account…";
    elements.accountName.removeAttribute("title");
    elements.signOut.hidden = true;
  }

  function clearPersonalData() {
    state.records = [];
    state.deleteId = null;
    state.storageMode = "checking";
    for (const dialog of [elements.editDialog, elements.deleteDialog]) {
      if (dialog.open) dialog.close();
    }
    for (const form of [elements.createForm, elements.editForm]) {
      form.reset();
      for (const input of form.querySelectorAll(
        'input:not([type="checkbox"]), textarea',
      ))
        input.value = "";
      for (const select of form.querySelectorAll("select"))
        select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    elements.search.value = "";
    elements.statusFilter.value = "all";
    elements.statusFilter.dispatchEvent(new Event("change", { bubbles: true }));
    elements.list.replaceChildren();
    elements.list.setAttribute("aria-busy", "false");
    elements.resultCount.textContent = "";
    elements.statCount.textContent = "—";
    elements.statPlaying.textContent = "—";
    elements.statRated.textContent = "—";
    elements.deleteDescription.textContent =
      "This will permanently delete this purchase from your journal.";
    for (const field of [
      elements.createError,
      elements.createSuccess,
      elements.editError,
      elements.deleteError,
    ])
      feedback(field);
    clearTimeout(toastTimeout);
    elements.toast.textContent = "";
    elements.toast.hidden = true;
  }

  function sessionNotice(
    heading,
    message,
    { signIn = false, retry = false } = {},
  ) {
    elements.sessionHeading.textContent = heading;
    elements.sessionMessage.textContent = message;
    elements.signIn.hidden = !signIn;
    elements.retrySession.hidden = !retry;
    elements.sessionNotice.hidden = false;
  }

  function resetAuthentication(status = "signed-out", message = "") {
    invalidateRequests();
    state.authStatus = status;
    state.user = null;
    clearPersonalData();
    hidePersonalViews();
    enableJournal(false);
    elements.accountName.textContent =
      status === "signed-out" ? "Not signed in" : "Account unavailable";
    if (status === "signed-out") {
      sessionNotice(
        "Sign in to open your journal",
        message ||
          "Your journal is private to your account. Sign in to continue.",
        { signIn: true },
      );
    } else {
      sessionNotice(
        "We could not confirm your account",
        message || "Check your connection and try again.",
        { signIn: true, retry: true },
      );
    }
  }

  async function apiRequest(path, options = {}, epoch = state.epoch) {
    const checkingAccount = path === "/api/me";
    if (epoch !== state.epoch || (!checkingAccount && !isCurrentAccount(epoch)))
      throw accountError("This request is no longer current.");
    const expectedUser = checkingAccount ? null : state.user.id;
    const controller = new AbortController();
    const headers = new Headers(options.headers || {});
    headers.set("Accept", "application/json");
    if (expectedUser) headers.set("X-Expected-User-ID", expectedUser);
    requests.add(controller);
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 20000);
    try {
      let response;
      try {
        response = await fetch(path, {
          cache: "no-store",
          credentials: "same-origin",
          ...options,
          headers,
          signal: controller.signal,
        });
      } catch {
        if (epoch !== state.epoch || (controller.signal.aborted && !timedOut))
          throw accountError("This request is no longer current.");
        throw new Error(
          timedOut
            ? "This is taking longer than expected. Please try again."
            : "We could not reach your journal. Check your connection and try again.",
        );
      }
      if (epoch !== state.epoch)
        throw accountError("This request is no longer current.");
      let payload;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (epoch !== state.epoch)
        throw accountError("This request is no longer current.");
      if (response.status === 401) {
        resetAuthentication(
          "signed-out",
          "Your session has ended. Sign in again to continue.",
        );
        throw accountError("Please sign in again.", "AUTH_REQUIRED");
      }
      const responseUser = response.headers.get("X-User-ID");
      if (
        !checkingAccount &&
        (payload?.code === "ACCOUNT_CHANGED" ||
          (responseUser && responseUser !== expectedUser))
      ) {
        resetAuthentication(
          "signed-out",
          "Your account changed. Sign in again to open the right journal.",
        );
        throw accountError("Your account changed.", "ACCOUNT_CHANGED");
      }
      if (!response.ok) {
        const detail =
          payload && typeof payload === "object"
            ? payload.details || payload.error
            : null;
        throw new Error(
          String(
            detail || "Your request could not be completed. Please try again.",
          ),
        );
      }
      if (payload === null)
        throw new Error(
          "We could not read the response from your journal. Please try again.",
        );
      if (checkingAccount) {
        if (!payload.user?.id || responseUser !== payload.user.id)
          throw new Error("We could not confirm which account is signed in.");
      } else if (responseUser !== expectedUser) {
        resetAuthentication(
          "error",
          "We could not confirm which account these records belong to. Please try again.",
        );
        throw accountError(
          "The account could not be confirmed.",
          "AUTH_REQUIRED",
        );
      }
      return payload;
    } finally {
      clearTimeout(timeout);
      requests.delete(controller);
    }
  }

  async function verifyAccount({ clear = false } = {}) {
    const previousId = state.user?.id;
    invalidateRequests();
    const epoch = state.epoch;
    state.authStatus = "checking";
    if (clear) clearPersonalData();
    hidePersonalViews();
    enableJournal(false);
    sessionNotice(
      "Opening your journal",
      "Checking your account before loading your purchases.",
    );
    try {
      const data = await apiRequest("/api/me", {}, epoch);
      if (epoch !== state.epoch || state.leaving) return;
      if (previousId && previousId !== data.user.id) clearPersonalData();
      state.user = data.user;
      state.storageMode = data.storage === "mongodb" ? "mongodb" : "local-demo";
      state.authStatus = "signed-in";
      elements.accountName.textContent = `Signed in as ${data.user.name || data.user.email || "you"}`;
      if (data.user.email) elements.accountName.title = data.user.email;
      elements.signOut.hidden = false;
      elements.sessionNotice.hidden = true;
      elements.previewNote.hidden = state.storageMode !== "local-demo";
      elements.workspace.hidden = false;
      elements.overview.hidden = false;
      delete document.body.dataset.accountChecking;
      enableJournal(true);
      await loadPurchases();
    } catch (error) {
      if (epoch !== state.epoch || state.leaving) return;
      resetAuthentication("error", error.message);
    }
  }

  function supportedCurrencies() {
    const fallback = [
      "CAD",
      "USD",
      "CNY",
      "JPY",
      "EUR",
      "GBP",
      "AUD",
      "NZD",
      "KRW",
      "TWD",
      "HKD",
      "SGD",
      "INR",
      "BRL",
      "MXN",
      "CHF",
      "SEK",
      "NOK",
      "DKK",
      "PLN",
      "TRY",
      "THB",
      "MYR",
      "PHP",
      "IDR",
      "VND",
      "AED",
      "SAR",
      "ZAR",
      "KWD",
      "BHD",
      "CLP",
    ];
    let codes = fallback;
    try {
      if (typeof Intl.supportedValuesOf === "function")
        codes = Intl.supportedValuesOf("currency");
    } catch {
      codes = fallback;
    }
    const unique = [...new Set([...currencyPriority, ...codes])];
    const priority = currencyPriority.filter((code) => unique.includes(code));
    const rest = unique
      .filter((code) => !currencyPriority.includes(code))
      .sort();
    return [...priority, ...rest];
  }

  function currencyLabel(code) {
    try {
      if (typeof Intl.DisplayNames === "function") {
        const name = new Intl.DisplayNames(["en"], { type: "currency" }).of(
          code,
        );
        if (name && name !== code) return `${code} · ${name}`;
      }
    } catch {
      /* return code */
    }
    return code;
  }

  function populateCurrencySelect(select, preferred = "CAD") {
    select.replaceChildren();
    supportedCurrencies().forEach((code) => {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = currencyLabel(code);
      select.append(option);
    });
    if (
      preferred &&
      ![...select.options].some((option) => option.value === preferred)
    ) {
      const option = new Option(currencyLabel(preferred), preferred);
      select.add(option);
    }
    select.value = preferred || "CAD";
  }

  function currencyDigits(code) {
    try {
      return new Intl.NumberFormat("en", {
        style: "currency",
        currency: code,
      }).resolvedOptions().maximumFractionDigits;
    } catch {
      return 2;
    }
  }

  // Exact string-to-integer conversion. No float multiplication or invented exchange rates.
  // E.g. CAD 19.99 -> amountMinor 1999, JPY 1200 -> amountMinor 1200.
  function toMinorUnit(rawValue, code) {
    const raw = String(rawValue ?? "").trim();
    if (raw === "") return null;
    if (!/^\d+(?:\.\d+)?$/.test(raw))
      throw new Error(
        "Enter a non-negative price using digits and a decimal point only.",
      );
    const digits = currencyDigits(code);
    const [whole, fraction = ""] = raw.split(".");
    if (fraction.length > digits) {
      throw new Error(
        `${code} uses ${digits} decimal place${digits === 1 ? "" : "s"}. Please adjust the price.`,
      );
    }
    const amount =
      BigInt(whole) * 10n ** BigInt(digits) +
      BigInt(fraction.padEnd(digits, "0") || "0");
    if (amount > BigInt(Number.MAX_SAFE_INTEGER))
      throw new Error("The price is too large to save safely.");
    return Number(amount);
  }

  function minorUnitToInput(amountMinor, code) {
    if (
      amountMinor === null ||
      amountMinor === undefined ||
      !Number.isFinite(Number(amountMinor))
    )
      return "";
    const digits = currencyDigits(code);
    const divisor = 10 ** digits;
    const amount = Number(amountMinor) / divisor;
    return amount.toFixed(digits);
  }

  function formattedPrice(record) {
    if (record.amountMinor === null || record.amountMinor === undefined)
      return "Price not recorded";
    const code = record.currency || "CAD";
    const value = Number(record.amountMinor) / 10 ** currencyDigits(code);
    if (!Number.isFinite(value)) return "Price unavailable";
    try {
      return new Intl.NumberFormat("en-CA", {
        style: "currency",
        currency: code,
        currencyDisplay: "code",
      }).format(value);
    } catch {
      return `${code} ${value}`;
    }
  }

  function feedback(element, message = "") {
    element.textContent = message;
    element.hidden = !message;
  }
  function announce(message) {
    elements.toast.textContent = message;
    elements.toast.hidden = false;
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      elements.toast.hidden = true;
    }, 4500);
  }
  function dateLabel(raw) {
    if (!raw) return "Earlier entry";
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return "Earlier entry";
    return `Added ${new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "short", day: "numeric" }).format(date)}`;
  }

  function updateStats() {
    if (state.authStatus !== "signed-in") return;
    elements.statCount.textContent = String(state.records.length);
    elements.statPlaying.textContent = String(
      state.records.filter((p) => p.playStatus === "playing").length,
    );
    elements.statRated.textContent = String(
      state.records.filter(
        (p) =>
          Number.isInteger(p.ratingStars) &&
          p.ratingStars >= 1 &&
          p.ratingStars <= 5,
      ).length,
    );
  }

  function cardMarkup(record) {
    const id = escapeHtml(record._id);
    const title = escapeHtml(record.gameTitle || "Untitled game");
    const status = escapeHtml(
      statusLabels[record.playStatus] || "Status unknown",
    );
    const price = escapeHtml(formattedPrice(record));
    const stars =
      Number.isInteger(record.ratingStars) &&
      record.ratingStars >= 1 &&
      record.ratingStars <= 5
        ? `<span class="aby-pill is-star" aria-label="${record.ratingStars} out of 5 stars">${"★".repeat(record.ratingStars)}${"☆".repeat(5 - record.ratingStars)}</span>`
        : '<span class="aby-pill">Not rated yet</span>';
    const worth =
      record.worthIt && worthLabels[record.worthIt]
        ? `<span class="aby-pill is-worth">${escapeHtml(worthLabels[record.worthIt])}</span>`
        : "";
    const teaser =
      record.reflection ||
      record.expectation ||
      record.purchaseReason ||
      "No notes yet. You can come back and reflect anytime.";
    const detailLine = (label, text) =>
      `<div class="aby-detail-field"><strong>${label}</strong>${escapeHtml(text || "Not recorded yet.")}</div>`;
    return `<article class="aby-card" data-record-id="${id}">
      <div class="aby-card-top">
        <div class="aby-card-main"><span class="aby-card-icon" aria-hidden="true">✦</span><div>
          <h3 class="aby-card-title">${title}</h3><p class="aby-card-meta">${escapeHtml(dateLabel(record.createdAt))}${record.isRetrospective ? " · Past purchase" : ""}</p>
        </div></div>
        <span class="aby-price">${price}</span>
      </div>
      <div class="aby-card-pills"><span class="aby-pill">${status}</span>${stars}${worth}</div>
      <p class="aby-card-quote">${escapeHtml(teaser.length > 155 ? teaser.slice(0, 152) + "…" : teaser)}</p>
      <details class="aby-card-details"><summary>Read the purchase story</summary>
        ${detailLine("Purchase date", record.purchasedOn || "Using date added")}
        ${detailLine("Main reason", record.motivation)}
        ${detailLine("Play time", record.hours != null ? record.hours + " h" : "")}
        ${detailLine("Why I bought it", record.purchaseReason)}
        ${detailLine("What I expected", record.expectation)}
        ${detailLine("What happened afterward", record.reflection)}
      </details>
      <div class="aby-card-footer"><div class="aby-card-actions">
        <button type="button" data-action="edit" data-id="${id}" aria-label="Edit ${title}">✎ Edit &amp; reflect</button>
        <button type="button" class="aby-delete" data-action="delete" data-id="${id}" aria-label="Delete ${title}">Delete</button>
      </div><span class="aby-when">Saved to your journal</span></div>
    </article>`;
  }

  function renderList() {
    if (state.authStatus !== "signed-in") return;
    const query = elements.search.value.trim().toLowerCase();
    const status = elements.statusFilter.value;
    const filtered = state.records.filter(
      (record) =>
        (status === "all" || record.playStatus === status) &&
        (!query ||
          [
            record.gameTitle,
            record.purchaseReason,
            record.expectation,
            record.reflection,
          ].some((value) =>
            String(value ?? "")
              .toLowerCase()
              .includes(query),
          )),
    );
    const total = state.records.length;
    elements.resultCount.textContent = `Showing ${filtered.length} of ${total} record${total === 1 ? "" : "s"}`;
    if (!filtered.length) {
      elements.list.innerHTML =
        total === 0
          ? '<div class="aby-empty"><span class="aby-empty-icon" aria-hidden="true">♡</span><strong>No purchases yet</strong><p>Begin with just a game title. The rest of the story can wait.</p><a class="button button-outline" href="#add-purchase">Add my first purchase →</a></div>'
          : '<div class="aby-empty"><span class="aby-empty-icon" aria-hidden="true">⌕</span><strong>No matching purchases</strong><p>Try another search or change the play status filter.</p><button type="button" id="reset-filters">Clear filters</button></div>';
      return;
    }
    elements.list.innerHTML = filtered.map(cardMarkup).join("");
  }

  async function loadPurchases() {
    const epoch = state.epoch;
    if (!isCurrentAccount(epoch)) return;
    const requestId = ++state.listRequest;
    const current = () =>
      isCurrentAccount(epoch) && requestId === state.listRequest;
    state.loading = true;
    elements.list.setAttribute("aria-busy", "true");
    elements.list.innerHTML =
      '<div class="aby-empty">Loading your journal…</div>';
    elements.resultCount.textContent = "Connecting to your journal…";
    elements.refresh.disabled = true;
    try {
      const { items, settings } = await apiRequest("/api/library", {}, epoch);
      const data = items.filter((x) => !x.wished);
      if (
        !elements.createForm.elements.purchasedOn.value &&
        !elements.createForm.elements.gameTitle.value
      ) {
        preferred = settings.currency;
        $("#currency").value = preferred;
        $("#currency").dispatchEvent(new Event("change"));
        elements.createForm.elements.purchasedOn.value = today();
      }
      if (!current()) return;
      if (!Array.isArray(data))
        throw new Error(
          "The API returned an unexpected response instead of a list.",
        );
      state.records = data
        .filter(
          (item) => item && typeof item === "object" && isObjectId(item._id),
        )
        .sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() -
            new Date(a.createdAt || 0).getTime(),
        );
      updateStats();
      renderList();
      if (location.search) {
        const id = new URLSearchParams(location.search).get("edit");
        if (id && findRecord(id)) {
          history.replaceState(null, "", location.pathname + "#journal");
          openEdit(id);
        }
      }
    } catch (error) {
      if (!current()) return;
      state.records = [];
      elements.resultCount.textContent = "Unable to load records";
      elements.list.replaceChildren();
      const holder = document.createElement("div");
      holder.className = "aby-empty";
      const title = document.createElement("strong");
      title.textContent = "Could not connect to your journal";
      const note = document.createElement("p");
      note.textContent = error.message;
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "Try again";
      retry.addEventListener("click", loadPurchases);
      holder.append(title, note, retry);
      elements.list.append(holder);
      elements.statCount.textContent = "—";
      elements.statPlaying.textContent = "—";
      elements.statRated.textContent = "—";
    } finally {
      if (current()) {
        elements.list.setAttribute("aria-busy", "false");
        elements.refresh.disabled = false;
        state.loading = false;
      }
    }
  }

  function payloadFromForm(form, prefix = "") {
    const value = (key) => form.elements.namedItem(key)?.value || "";
    const name = value("gameTitle").trim();
    if (!name) throw new Error("Please enter a game title.");
    if (name.length > 120) throw new Error("Game title is too long.");
    const currency = value("currency") || "CAD";
    if (!/^[A-Z]{3}$/.test(currency))
      throw new Error("Choose a valid 3-letter currency code.");
    const purchaseReason = value("purchaseReason").trim();
    const expectation = value("expectation").trim();
    if (purchaseReason.length > 1200 || expectation.length > 1200)
      throw new Error("Please shorten your notes.");
    return {
      gameTitle: name,
      purchasedOn: value("purchasedOn") || null,
      motivation: value("motivation"),
      hours: value("hours") === "" ? null : Number(value("hours")),
      amountMinor: toMinorUnit(value("amount"), currency),
      currency,
      purchaseReason,
      expectation,
      isRetrospective: form.elements.namedItem("isRetrospective").checked,
    };
  }

  elements.createForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const epoch = state.epoch;
    if (!isCurrentAccount(epoch) || elements.saveButton.disabled) return;
    feedback(elements.createError);
    feedback(elements.createSuccess);
    let payload;
    try {
      payload = {
        ...payloadFromForm(elements.createForm),
        playStatus: "not_started",
      };
    } catch (error) {
      feedback(elements.createError, error.message);
      return;
    }
    elements.saveButton.disabled = true;
    elements.saveButton.textContent = "Saving…";
    try {
      await apiRequest(
        API,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        epoch,
      );
      if (!isCurrentAccount(epoch)) return;
      elements.createForm.reset();
      $("#currency").value = preferred;
      $("#currency").dispatchEvent(new Event("change"));
      elements.createForm.elements.purchasedOn.value = today();
      feedback(
        elements.createSuccess,
        "Saved! Your game is now in the journal.",
      );
      announce("Purchase saved successfully.");
      await loadPurchases();
      if (isCurrentAccount(epoch))
        $("#journal").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      if (isCurrentAccount(epoch))
        feedback(elements.createError, error.message);
    } finally {
      if (isCurrentAccount(epoch)) {
        elements.saveButton.disabled = false;
        elements.saveButton.innerHTML =
          'Save purchase <span aria-hidden="true">→</span>';
      }
    }
  });

  function findRecord(id) {
    return state.records.find((record) => String(record._id) === String(id));
  }

  function openEdit(id) {
    if (state.authStatus !== "signed-in") return;
    const record = findRecord(id);
    if (!record) {
      announce("Record no longer available. Please refresh.");
      return;
    }
    feedback(elements.editError);
    const form = elements.editForm;
    form.elements.namedItem("id").value = record._id;
    form.elements.namedItem("gameTitle").value = record.gameTitle || "";
    const code = record.currency || "CAD";
    populateCurrencySelect(form.elements.namedItem("currency"), code);
    form.elements.namedItem("amount").value = minorUnitToInput(
      record.amountMinor,
      code,
    );
    form.elements.hours.value = record.hours ?? "";
    form.elements.purchasedOn.value = record.purchasedOn || "";
    form.elements.motivation.value = record.motivation || "";
    form.elements.namedItem("purchaseReason").value =
      record.purchaseReason || "";
    form.elements.namedItem("expectation").value = record.expectation || "";
    form.elements.namedItem("playStatus").value = statusLabels[
      record.playStatus
    ]
      ? record.playStatus
      : "not_started";
    form.elements.namedItem("ratingStars").value =
      record.ratingStars == null ? "" : String(record.ratingStars);
    form.elements.namedItem("worthIt").value = worthLabels[record.worthIt]
      ? record.worthIt
      : "";
    form.elements.namedItem("reflection").value = record.reflection || "";
    form.elements.namedItem("isRetrospective").checked = Boolean(
      record.isRetrospective,
    );
    elements.editDialog.showModal();
    form.elements.namedItem("gameTitle").focus();
  }

  elements.editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const epoch = state.epoch;
    if (!isCurrentAccount(epoch) || elements.editSave.disabled) return;
    feedback(elements.editError);
    const form = elements.editForm;
    let payload;
    try {
      payload = payloadFromForm(form);
      payload.playStatus = form.elements.namedItem("playStatus").value;
      payload.ratingStars = form.elements.namedItem("ratingStars").value
        ? Number(form.elements.namedItem("ratingStars").value)
        : null;
      payload.worthIt = form.elements.namedItem("worthIt").value || null;
      payload.reflection = form.elements.namedItem("reflection").value.trim();
      if (payload.reflection.length > 2400)
        throw new Error("Please shorten your reflection.");
    } catch (error) {
      feedback(elements.editError, error.message);
      return;
    }
    const id = form.elements.namedItem("id").value;
    if (!isObjectId(id)) {
      feedback(elements.editError, "Invalid record ID.");
      return;
    }
    elements.editSave.disabled = true;
    elements.editSave.textContent = "Saving…";
    try {
      await apiRequest(
        `${API}/${id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        epoch,
      );
      if (!isCurrentAccount(epoch)) return;
      elements.editDialog.close();
      announce("Your purchase story was updated.");
      await loadPurchases();
    } catch (error) {
      if (isCurrentAccount(epoch)) feedback(elements.editError, error.message);
    } finally {
      if (isCurrentAccount(epoch)) {
        elements.editSave.disabled = false;
        elements.editSave.innerHTML =
          'Save changes <span aria-hidden="true">→</span>';
      }
    }
  });

  function openDelete(id) {
    if (state.authStatus !== "signed-in") return;
    const record = findRecord(id);
    if (!record) {
      announce("Record no longer available.");
      return;
    }
    feedback(elements.deleteError);
    state.deleteId = id;
    elements.deleteDescription.textContent = `“${record.gameTitle || "This game"}” will be permanently deleted from your journal. This action cannot be undone.`;
    elements.deleteDialog.showModal();
  }

  elements.deleteConfirm.addEventListener("click", async () => {
    const epoch = state.epoch;
    if (!isCurrentAccount(epoch) || elements.deleteConfirm.disabled) return;
    const id = state.deleteId;
    if (!isObjectId(id)) return;
    elements.deleteConfirm.disabled = true;
    elements.deleteConfirm.textContent = "Deleting…";
    feedback(elements.deleteError);
    try {
      await apiRequest(`${API}/${id}`, { method: "DELETE" }, epoch);
      if (!isCurrentAccount(epoch)) return;
      elements.deleteDialog.close();
      state.deleteId = null;
      announce("Purchase deleted.");
      await loadPurchases();
    } catch (error) {
      if (isCurrentAccount(epoch))
        feedback(elements.deleteError, error.message);
    } finally {
      if (isCurrentAccount(epoch)) {
        elements.deleteConfirm.disabled = false;
        elements.deleteConfirm.textContent = "Yes, delete it";
      }
    }
  });

  elements.list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const { action, id } = button.dataset;
    if (!isObjectId(id)) return;
    if (action === "edit") openEdit(id);
    else if (action === "delete") openDelete(id);
  });
  elements.list.addEventListener("click", (event) => {
    if (event.target.id === "reset-filters") {
      elements.search.value = "";
      elements.statusFilter.value = "all";
      renderList();
    }
  });
  elements.search.addEventListener("input", renderList);
  elements.statusFilter.addEventListener("change", renderList);
  elements.refresh.addEventListener("click", loadPurchases);
  $("#edit-close").addEventListener("click", () => elements.editDialog.close());
  $("#edit-cancel").addEventListener("click", () =>
    elements.editDialog.close(),
  );
  $("#delete-close").addEventListener("click", () =>
    elements.deleteDialog.close(),
  );
  $("#delete-cancel").addEventListener("click", () =>
    elements.deleteDialog.close(),
  );
  for (const dialog of [elements.editDialog, elements.deleteDialog]) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
  elements.deleteDialog.addEventListener("close", () => {
    state.deleteId = null;
  });

  populateCurrencySelect($("#currency"), "CAD");
  populateCurrencySelect($("#edit-currency"), "CAD");
  elements.retrySession.addEventListener("click", () => {
    void verifyAccount({ clear: true });
  });

  // A second tab can end the session while this page is open. No personal data
  // is put in the broadcast channel or in localStorage.
  let accountChannel = null;
  try {
    if (typeof BroadcastChannel === "function") {
      accountChannel = new BroadcastChannel("beyond-the-buy-account");
      accountChannel.addEventListener("message", (event) => {
        if (event.data === "session-changed")
          resetAuthentication(
            "signed-out",
            "Your session changed in another tab. Sign in to continue.",
          );
      });
    }
  } catch {
    /* Returning to the page still checks /api/me. */
  }

  elements.signOut.addEventListener("click", () => {
    state.leaving = true;
    resetAuthentication("signed-out", "You are signing out.");
    accountChannel?.postMessage("session-changed");
  });

  window.addEventListener("pagehide", () => {
    state.leaving = true;
    invalidateRequests();
    clearPersonalData();
    hidePersonalViews();
    enableJournal(false);
    state.user = null;
    state.authStatus = "checking";
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      state.leaving = false;
      void verifyAccount({ clear: true });
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (state.leaving) return;
    if (document.hidden) {
      invalidateRequests();
      state.authStatus = "checking";
      hidePersonalViews();
      enableJournal(false);
    } else {
      // Keep an unfinished form only if the same account is confirmed again.
      void verifyAccount();
    }
  });

  void verifyAccount({ clear: true });
})();
