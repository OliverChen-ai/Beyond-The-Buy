import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

const INPUT_FIELDS = Object.freeze([
  "purchasedOn",
  "hours",
  "motivation",
  "gameTitle",
  "amountMinor",
  "currency",
  "purchaseReason",
  "expectation",
  "playStatus",
  "ratingStars",
  "worthIt",
  "reflection",
  "isRetrospective",
]);
const TEXT_FIELDS = new Set([
  "gameTitle",
  "currency",
  "purchaseReason",
  "expectation",
  "playStatus",
  "worthIt",
  "reflection",
]);

export class PurchaseInputError extends Error {
  constructor(message, details) {
    super(message);
    this.name = "PurchaseInputError";
    this.status = 400;
    this.details = details;
  }
}

export function isPurchaseId(value) {
  return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
}

function assertOwner(ownerId) {
  if (typeof ownerId !== "string" || !ownerId || ownerId.length > 1024) {
    throw new Error("A verified account identifier is required");
  }
}

function cleanPayload(payload, { partial = false } = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new PurchaseInputError("A JSON object is required");
  }
  if (Object.hasOwn(payload, "ownerId")) {
    throw new PurchaseInputError("Record ownership is assigned by the server");
  }
  const result = {};
  for (const field of INPUT_FIELDS) {
    if (!Object.hasOwn(payload, field)) continue;
    const value = payload[field];
    if (TEXT_FIELDS.has(field)) {
      const nullable = field === "currency" || field === "worthIt";
      if (!(nullable && value === null) && typeof value !== "string") {
        throw new PurchaseInputError(
          "Invalid purchase data",
          `${field} must be text${nullable ? " or null" : ""}`,
        );
      }
    }
    if (
      field === "amountMinor" &&
      value !== null &&
      (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    ) {
      throw new PurchaseInputError(
        "Invalid purchase data",
        "amountMinor must be a non-negative whole number or null",
      );
    }
    if (
      field === "ratingStars" &&
      value !== null &&
      (typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > 5)
    ) {
      throw new PurchaseInputError(
        "Invalid purchase data",
        "ratingStars must be null or an integer from 1 to 5",
      );
    }
    if (field === "isRetrospective" && typeof value !== "boolean") {
      throw new PurchaseInputError(
        "Invalid purchase data",
        "isRetrospective must be true or false",
      );
    }
    if (
      field === "hours" &&
      value !== null &&
      (!Number.isFinite(value) || value < 0 || value > 100000)
    )
      throw new PurchaseInputError("Enter valid hours.");
    if (field === "motivation" && typeof value !== "string")
      throw new PurchaseInputError("Choose a motivation.");
    if (
      field === "purchasedOn" &&
      value !== null &&
      (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(Date.parse(value)) ||
        new Date(value).toISOString().slice(0, 10) !== value)
    )
      throw new PurchaseInputError("Use a valid purchase date.");
    result[field] = value;
  }
  if (partial && Object.keys(result).length === 0) {
    throw new PurchaseInputError("No valid fields provided");
  }
  return result;
}

const purchaseSchema = new mongoose.Schema(
  {
    wished: { type: Boolean, default: false },
    wishKey: String,
    hours: { type: Number, default: null, min: 0, max: 100000 },
    purchasedOn: { type: String, default: null },
    motivation: {
      type: String,
      enum: [
        "",
        "Sale",
        "Friend",
        "Impulse",
        "Planned",
        "Art & story",
        "Other",
      ],
      default: "",
    },
    ownerId: { type: String, required: true, immutable: true, maxlength: 1024 },
    gameTitle: { type: String, required: true, trim: true, maxlength: 120 },
    amountMinor: {
      type: Number,
      default: null,
      min: 0,
      validate: {
        validator: (value) => value == null || Number.isSafeInteger(value),
        message: "amountMinor must be a non-negative whole number",
      },
    },
    currency: {
      type: String,
      default: null,
      uppercase: true,
      match: /^[A-Z]{3}$/,
    },
    purchaseReason: { type: String, default: "", maxlength: 1200 },
    expectation: { type: String, default: "", maxlength: 1200 },
    playStatus: {
      type: String,
      required: true,
      enum: ["not_started", "playing", "completed", "stopped"],
      default: "not_started",
    },
    ratingStars: { type: Number, enum: [1, 2, 3, 4, 5], default: null },
    worthIt: {
      type: String,
      enum: ["worth_it", "somewhat", "not_worth_it", "not_sure"],
      default: null,
    },
    reflection: { type: String, default: "", maxlength: 2400 },
    isRetrospective: { type: Boolean, default: false },
    cheapSharkGameId: { type: String, default: null },
  },
  { collection: "purchases", timestamps: true },
);

purchaseSchema.index(
  { ownerId: 1, wishKey: 1 },
  { unique: true, partialFilterExpression: { wished: true } },
);
purchaseSchema.index({ ownerId: 1, createdAt: -1, _id: -1 });
purchaseSchema.pre("validate", function () {
  if (this.amountMinor != null && !this.currency) {
    this.invalidate(
      "currency",
      "A currency is required when a price is recorded",
    );
  }
});

// Validation uses Mongoose without making a database connection in local mode.
const ValidationPurchase =
  mongoose.models.BeyondPurchaseValidation ||
  mongoose.model("BeyondPurchaseValidation", purchaseSchema);

function jsonRecord(value) {
  return JSON.parse(JSON.stringify(value));
}

async function validateRecord(source) {
  const document = new ValidationPurchase(source);
  await document.validate();
  return jsonRecord(document.toObject());
}

function latestFirst(a, b) {
  return (
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
    String(b._id).localeCompare(String(a._id))
  );
}

function resultLimit(value = 50) {
  return Number.isInteger(value) ? Math.max(1, Math.min(50, value)) : 50;
}

/**
 * Persistent preview storage for one local Node process. Authentication and
 * ownership still apply. Use MongoDB for a hosted deployment or multiple workers.
 */
export class LocalPurchaseStore {
  kind = "local-demo";
  #records = [];
  #queue = Promise.resolve();
  #initialization;

  constructor({ filePath }) {
    if (typeof filePath !== "string" || !filePath)
      throw new Error("A local data file path is required");
    this.filePath = path.resolve(filePath);
  }

  async initialize() {
    this.#initialization ??= this.#load();
    await this.#initialization;
    return this;
  }

  async #load() {
    await fs.mkdir(path.dirname(this.filePath), {
      recursive: true,
      mode: 0o700,
    });
    let contents;
    try {
      contents = await fs.readFile(this.filePath, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      await this.#persist([]);
      this.#records = [];
      return;
    }
    const records = JSON.parse(contents);
    if (!Array.isArray(records))
      throw new Error("The local purchase file must contain an array");
    const ids = new Set();
    for (const record of records) {
      if (
        !record ||
        !isPurchaseId(record._id) ||
        typeof record.ownerId !== "string" ||
        !record.ownerId ||
        !record.createdAt ||
        !record.updatedAt ||
        ids.has(record._id)
      ) {
        throw new Error(
          "The local purchase file contains invalid or ownerless records",
        );
      }
      ids.add(record._id);
      await validateRecord(record);
    }
    this.#records = records;
  }

  async #persist(records) {
    const tempPath = path.join(
      path.dirname(this.filePath),
      `.${path.basename(this.filePath)}.${process.pid}.${randomUUID()}.tmp`,
    );
    try {
      await fs.writeFile(tempPath, `${JSON.stringify(records, null, 2)}\n`, {
        encoding: "utf8",
        mode: 0o600,
        flag: "wx",
      });
      await fs.rename(tempPath, this.filePath);
    } catch (error) {
      await fs.unlink(tempPath).catch(() => {});
      throw error;
    }
  }

  async #mutate(operation) {
    await this.initialize();
    const pending = this.#queue.then(operation);
    // Recover the queue after a failed write; the caller still sees the error.
    this.#queue = pending.catch(() => {});
    return pending;
  }

  async library(ownerId) {
    assertOwner(ownerId);
    await this.initialize();
    await this.#queue;
    return jsonRecord(
      this.#records.filter((x) => x.ownerId === ownerId).sort(latestFirst),
    );
  }
  async wish(ownerId, entry) {
    return this.#mutate(async () => {
      const old = this.#records.find(
        (x) => x.ownerId === ownerId && x.wished && x.wishKey === entry.wishKey,
      );
      if (old) return jsonRecord(old);
      const now = new Date().toISOString();
      const row = await validateRecord({
        ...entry,
        ownerId,
        wished: true,
        createdAt: now,
        updatedAt: now,
      });
      const next = [...this.#records, row];
      await this.#persist(next);
      this.#records = next;
      return jsonRecord(row);
    });
  }
  async resolveWish(ownerId, id, payload) {
    return this.#mutate(async () => {
      const index = this.#records.findIndex(
        (x) => x.ownerId === ownerId && x._id === id && x.wished,
      );
      if (index < 0) return null;
      const next = [...this.#records];
      const old = next[index];
      const now = new Date().toISOString();
      if (payload)
        next[index] = await validateRecord({
          ...old,
          ...cleanPayload(payload),
          gameTitle: old.gameTitle,
          wished: false,
          createdAt: now,
          updatedAt: now,
        });
      else next.splice(index, 1);
      await this.#persist(next);
      this.#records = next;
      return jsonRecord(payload ? next[index] : old);
    });
  }
  async list(ownerId, { limit = 50 } = {}) {
    assertOwner(ownerId);
    await this.initialize();
    await this.#queue;
    return jsonRecord(
      this.#records
        .filter((record) => record.ownerId === ownerId && !record.wished)
        .sort(latestFirst)
        .slice(0, resultLimit(limit)),
    );
  }

  async get(ownerId, id) {
    assertOwner(ownerId);
    await this.initialize();
    await this.#queue;
    const record = this.#records.find(
      (item) => item.ownerId === ownerId && item._id === id && !item.wished,
    );
    return record ? jsonRecord(record) : null;
  }

  async create(ownerId, payload) {
    assertOwner(ownerId);
    const safe = cleanPayload(payload);
    return this.#mutate(async () => {
      const now = new Date().toISOString();
      const record = await validateRecord({
        ...safe,
        ownerId,
        _id: new mongoose.Types.ObjectId().toString(),
        createdAt: now,
        updatedAt: now,
        __v: 0,
      });
      const next = [...this.#records, record];
      await this.#persist(next);
      this.#records = next;
      return jsonRecord(record);
    });
  }

  async update(ownerId, id, payload) {
    assertOwner(ownerId);
    const safe = cleanPayload(payload, { partial: true });
    return this.#mutate(async () => {
      const index = this.#records.findIndex(
        (record) =>
          record.ownerId === ownerId && record._id === id && !record.wished,
      );
      if (index < 0) return null;
      const record = await validateRecord({
        ...this.#records[index],
        ...safe,
        ownerId,
        _id: id,
        updatedAt: new Date().toISOString(),
      });
      const next = [...this.#records];
      next[index] = record;
      await this.#persist(next);
      this.#records = next;
      return jsonRecord(record);
    });
  }

  async delete(ownerId, id) {
    assertOwner(ownerId);
    return this.#mutate(async () => {
      const index = this.#records.findIndex(
        (record) =>
          record.ownerId === ownerId && record._id === id && !record.wished,
      );
      if (index < 0) return null;
      const removed = this.#records[index];
      const next = this.#records.filter((_, position) => position !== index);
      await this.#persist(next);
      this.#records = next;
      return jsonRecord(removed);
    });
  }

  async close() {
    await this.#queue;
  }
}

/** An already connected, dedicated Mongoose Connection is required. */
export class MongoPurchaseStore {
  kind = "mongodb";

  constructor({ connection }) {
    if (!connection || typeof connection.model !== "function") {
      throw new Error("A dedicated Mongoose connection is required");
    }
    this.connection = connection;
    this.model =
      connection.models.BeyondPurchase ||
      connection.model("BeyondPurchase", purchaseSchema);
  }

  async initialize() {
    await this.model.init();
    return this;
  }

  async library(ownerId) {
    assertOwner(ownerId);
    return this.model.find({ ownerId }).sort({ createdAt: -1, _id: -1 }).lean();
  }
  async wish(ownerId, entry) {
    const filter = { ownerId, wished: true, wishKey: entry.wishKey };
    return this.model
      .findOneAndUpdate(
        filter,
        { $setOnInsert: { ...entry, ownerId, wished: true } },
        { upsert: true, returnDocument: "after", runValidators: true },
      )
      .lean();
  }
  async resolveWish(ownerId, id, payload) {
    const filter = { ownerId, _id: id, wished: true };
    if (!payload) return this.model.findOneAndDelete(filter).lean();
    const safe = cleanPayload(payload);
    delete safe.gameTitle;
    const old = await this.model.findOne(filter).lean();
    if (!old) return null;
    await validateRecord({ ...old, ...safe, wished: false });
    const now = new Date();
    return this.model
      .findOneAndUpdate(
        filter,
        { $set: { ...safe, wished: false, createdAt: now, updatedAt: now } },
        {
          timestamps: false,
          overwriteImmutable: true,
          returnDocument: "after",
          runValidators: true,
        },
      )
      .lean();
  }
  async list(ownerId, { limit = 50 } = {}) {
    assertOwner(ownerId);
    return this.model
      .find({ ownerId, wished: { $ne: true } })
      .sort({ createdAt: -1, _id: -1 })
      .limit(resultLimit(limit))
      .lean();
  }

  async get(ownerId, id) {
    assertOwner(ownerId);
    return this.model
      .findOne({ _id: id, ownerId, wished: { $ne: true } })
      .lean();
  }

  async create(ownerId, payload) {
    assertOwner(ownerId);
    const safe = cleanPayload(payload);
    const document = await this.model.create({ ...safe, ownerId });
    return document.toObject();
  }

  async update(ownerId, id, payload) {
    assertOwner(ownerId);
    const safe = cleanPayload(payload, { partial: true });
    const previous = await this.model
      .findOne({ _id: id, ownerId, wished: { $ne: true } })
      .lean();
    if (!previous) return null;
    // Full-record validation also checks fields whose relationship spans updates.
    await validateRecord({ ...previous, ...safe, ownerId });
    return this.model
      .findOneAndUpdate(
        { _id: id, ownerId, wished: { $ne: true } },
        { $set: safe },
        { returnDocument: "after", runValidators: true },
      )
      .lean();
  }

  async delete(ownerId, id) {
    assertOwner(ownerId);
    return this.model
      .findOneAndDelete({ _id: id, ownerId, wished: { $ne: true } })
      .lean();
  }

  async close() {
    await this.connection.close();
  }
}

export function createPurchaseStore({ connection, filePath }) {
  return connection
    ? new MongoPurchaseStore({ connection })
    : new LocalPurchaseStore({ filePath });
}
