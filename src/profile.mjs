import fs from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { PurchaseInputError } from "./purchases.mjs";
const defaults = {
  nickname: "",
  bio: "",
  avatar: "Cat",
  currency: "CAD",
  budget: null,
};
function validAvatar(value) {
  if (["Cat", "Fox", "Bear", "Rabbit", "Panda", "Frog"].includes(value))
    return true;
  const prefix = "data:image/jpeg;base64,";
  if (
    typeof value !== "string" ||
    value.length > 28000 ||
    !value.startsWith(prefix)
  )
    return false;
  const encoded = value.slice(prefix.length),
    data = Buffer.from(encoded, "base64");
  if (
    data.length < 128 ||
    data.toString("base64") !== encoded ||
    data.readUInt16BE(0) !== 0xffd8 ||
    data.readUInt16BE(data.length - 2) !== 0xffd9
  )
    return false;
  // The browser encodes a square thumbnail. Check its JPEG frame before saving.
  for (let i = 2; i + 9 < data.length;) {
    if (data[i] !== 255) return false;
    const marker = data[i + 1],
      size = data.readUInt16BE(i + 2);
    if (size < 2 || i + 2 + size > data.length) return false;
    if (marker === 0xc0 || marker === 0xc2)
      return (
        size >= 11 &&
        data.readUInt16BE(i + 5) === 192 &&
        data.readUInt16BE(i + 7) === 192
      );
    if (marker === 0xda) return false;
    i += size + 2;
  }
  return false;
}
export function checkProfile(p) {
  if (
    !p ||
    typeof p.nickname !== "string" ||
    p.nickname.length > 36 ||
    typeof p.bio !== "string" ||
    p.bio.length > 180 ||
    !validAvatar(p.avatar) ||
    (!Intl.supportedValuesOf("currency").includes(p.currency) &&
      p.currency !== "TWD") ||
    (p.budget !== null &&
      (!Number.isSafeInteger(p.budget) || p.budget < 0 || p.budget > 1e12))
  )
    throw new PurchaseInputError("Check your profile and monthly budget.");
  return {
    nickname: p.nickname.trim(),
    bio: p.bio.trim(),
    currency: p.currency,
    avatar: p.avatar,
    budget: p.budget,
  };
}
export async function profile(store, id, update) {
  if (store.connection) {
    const c = store.connection.collection("profiles");
    if (update)
      await c.updateOne({ _id: id }, { $set: update }, { upsert: true });
    const row = await c.findOne({ _id: id });
    if (!row) return defaults;
    delete row._id;
    return row;
  }
  const file =
    store.filePath +
    "." +
    createHash("sha256").update(id).digest("hex") +
    ".json";
  if (update) {
    const tmp = file + randomUUID();
    await fs.writeFile(tmp, JSON.stringify(update), { mode: 0o600 });
    await fs.rename(tmp, file);
    return update;
  }
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return defaults;
    throw e;
  }
}
