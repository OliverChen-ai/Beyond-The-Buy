import { profile, checkProfile } from "./profile.mjs";
import path from "node:path";
import express from "express";
import { isPurchaseId, PurchaseInputError } from "./purchases.mjs";

const PRIVATE_PAGE = "/after-you-buy/";
const LOGIN_URL = `/auth/login?returnTo=${encodeURIComponent(PRIVATE_PAGE)}`;

function signedIn(req) {
  return typeof req.account?.id === "string" && req.account.id.length > 0;
}

function noStore(_req, res, next) {
  res.set("Cache-Control", "no-store");
  res.set("Pragma", "no-cache");
  res.vary("Cookie");
  next();
}

function requireAccount(req, res, next) {
  if (!signedIn(req)) {
    return res
      .status(401)
      .json({
        error: "Please sign in to view your journal",
        loginUrl: LOGIN_URL,
      });
  }
  res.set("X-User-ID", req.account.id);
  next();
}

function requirePurchaseId(req, res, next) {
  if (!isPurchaseId(req.params.id))
    return res.status(400).json({ error: "Invalid purchase ID" });
  next();
}

function accountConcurrencyGuard(req, res, next) {
  const expected = req.get("X-Expected-User-ID");
  if (expected !== undefined && expected !== req.account.id) {
    return res.status(409).json({
      code: "ACCOUNT_CHANGED",
      error: "Your account changed. Please sign in again.",
    });
  }
  next();
}

/**
 * Authentication must be a trusted server middleware that sets req.account.
 * No account can be supplied through a browser header, body, query or cookie here.
 */
export function createApp({
  store,
  authenticationMiddleware,
  baseUrl,
  publicDir,
  logger = console,
}) {
  if (!store) throw new Error("A purchase store is required");
  if (typeof authenticationMiddleware !== "function")
    throw new Error("Trusted authentication middleware is required");
  if (!path.isAbsolute(publicDir || ""))
    throw new Error("An absolute public directory is required");
  const baseOrigin = new URL(baseUrl).origin;
  const app = express();
  app.disable("x-powered-by");

  // The adapter owns Auth0's /auth/login, /auth/logout and /auth/callback routes.
  app.use(authenticationMiddleware);
  app.use("/api", noStore);

  app.get("/api/health", (_req, res) =>
    res.json({
      app: "Beyond the Buy",
      status: "running",
      storage: store.kind,
      localOnly: store.kind === "local-demo",
      access: "personal-accounts",
    }),
  );

  app.get("/api/me", requireAccount, (req, res) =>
    res.json({
      user: {
        id: req.account.id,
        name: req.account.name || "",
        email: req.account.email || "",
      },
      storage: store.kind,
    }),
  );

  app.use(
    ["/api/purchases", "/api/library", "/api/profile", "/api/wishes"],
    requireAccount,
    accountConcurrencyGuard,
    (req, res, next) => {
      if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
      const origin = req.get("Origin");
      if (
        (origin && origin !== baseOrigin) ||
        req.get("Sec-Fetch-Site") === "cross-site"
      ) {
        return res.status(403).json({ error: "Request origin not allowed" });
      }
      const hasBody =
        Boolean(req.get("Transfer-Encoding")) ||
        Number(req.get("Content-Length") || 0) > 0;
      if (["POST", "PUT", "PATCH"].includes(req.method) && !hasBody) {
        return res
          .status(400)
          .json({ error: "A JSON request body is required" });
      }
      if (hasBody && !req.is("application/json")) {
        return res
          .status(415)
          .json({ error: "Use application/json for purchase requests" });
      }
      next();
    },
  );
  app.use(
    ["/api/purchases", "/api/library", "/api/profile", "/api/wishes"],
    express.json({ limit: "32kb", strict: true }),
  );
  app.use(
    ["/api/purchases", "/api/library", "/api/profile", "/api/wishes"],
    (req, res, next) => {
      if (
        req.body &&
        typeof req.body === "object" &&
        Object.hasOwn(req.body, "ownerId")
      ) {
        return res
          .status(400)
          .json({ error: "Record ownership is assigned by the server" });
      }
      next();
    },
  );

  app.get("/api/library", async (req, res) => {
    const owner = req.account.id;
    const [items, settings] = await Promise.all([
      store.library(owner),
      profile(store, owner),
    ]);
    res.json({ items, settings });
  });
  app.get("/api/profile", async (req, res) =>
    res.json(await profile(store, req.account.id)),
  );
  app.put("/api/profile", async (req, res) =>
    res.json(await profile(store, req.account.id, checkProfile(req.body))),
  );
  app.post("/api/wishes", async (req, res) => {
    const { gameTitle, cheapSharkGameId = null } = req.body || {};
    if (
      typeof gameTitle !== "string" ||
      !gameTitle.trim() ||
      gameTitle.length > 120 ||
      (cheapSharkGameId !== null &&
        (typeof cheapSharkGameId !== "string" ||
          !/^\d{1,20}$/.test(cheapSharkGameId)))
    )
      throw new PurchaseInputError("Enter a valid game title.");
    res.json(
      await store.wish(req.account.id, {
        gameTitle: gameTitle.trim(),
        cheapSharkGameId,
        wishKey: gameTitle.trim().normalize("NFKC").toLowerCase(),
      }),
    );
  });
  app
    .route("/api/wishes/:id")
    .all(requirePurchaseId)
    .delete(resolve)
    .post(resolve);
  async function resolve(req, res) {
    if (req.method === "POST" && !req.body?.purchasedOn)
      throw new PurchaseInputError("Choose a purchase date.");
    const row = await store.resolveWish(
      req.account.id,
      req.params.id,
      req.method === "POST" ? req.body : null,
    );
    if (!row)
      return res
        .status(404)
        .json({ error: "Wish no longer available. Refresh your list." });
    res.json(row);
  }
  app.get("/api/purchases", async (req, res) => {
    res.set("X-Records-Limit", "50");
    res.json(await store.list(req.account.id, { limit: 50 }));
  });

  app.get("/api/purchases/:id", requirePurchaseId, async (req, res) => {
    const record = await store.get(req.account.id, req.params.id);
    if (!record) return res.status(404).json({ error: "Purchase not found" });
    res.json(record);
  });

  app.post("/api/purchases", async (req, res) => {
    const record = await store.create(req.account.id, req.body);
    res.status(201).json(record);
  });

  app.put("/api/purchases/:id", requirePurchaseId, async (req, res) => {
    const record = await store.update(req.account.id, req.params.id, req.body);
    if (!record) return res.status(404).json({ error: "Purchase not found" });
    res.json(record);
  });

  app.delete("/api/purchases/:id", requirePurchaseId, async (req, res) => {
    const record = await store.delete(req.account.id, req.params.id);
    if (!record) return res.status(404).json({ error: "Purchase not found" });
    res.json({
      message: "Purchase deleted successfully",
      deletedId: record._id,
      gameTitle: record.gameTitle,
    });
  });

  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "API route not found" }),
  );

  // Decode before checking so encoded static paths cannot bypass the page gate.
  app.use((req, res, next) => {
    let pathname;
    try {
      pathname = path.posix.normalize(
        decodeURIComponent(req.path).replaceAll("\\", "/"),
      );
    } catch {
      return res.status(400).send("Invalid request path");
    }
    if (pathname === "/after-you-buy" || pathname.startsWith(PRIVATE_PAGE)) {
      return noStore(req, res, () => {
        if (!signedIn(req)) return res.redirect(303, LOGIN_URL);
        next();
      });
    }
    next();
  });
  app.use(express.static(publicDir, { dotfiles: "deny" }));

  app.use((error, _req, res, _next) => {
    if (res.headersSent) return _next(error);
    res.set("Cache-Control", "no-store");
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "The request body is too large" });
    }
    if (
      error.type === "entity.parse.failed" ||
      error.type === "request.size.invalid"
    ) {
      return res
        .status(400)
        .json({ error: "The request body must be valid JSON" });
    }
    if (error instanceof PurchaseInputError) {
      return res
        .status(400)
        .json({
          error: error.message,
          ...(error.details ? { details: error.details } : {}),
        });
    }
    if (error.name === "ValidationError" || error.name === "CastError") {
      const fields = error.errors
        ? Object.keys(error.errors).join(", ")
        : error.path;
      return res
        .status(400)
        .json({
          error: "Invalid purchase data",
          ...(fields ? { details: `Check these fields: ${fields}` } : {}),
        });
    }
    logger?.error?.("Purchase application error:", error.message);
    res
      .status(500)
      .json({ error: "The request could not be completed. Please try again." });
  });

  return app;
}
