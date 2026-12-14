import test from "node:test";
import assert from "node:assert/strict";
import { summary, minor } from "../public/stats.mjs";
test("different currencies, years, wishes and missing prices stay separate", () => {
  const base = {
    createdAt: "2026-01-02T01:00:00Z",
    amountMinor: 2400,
    currency: "CAD",
    motivation: "Sale",
    hours: 2,
    worthIt: "worth_it",
  };
  const s = summary(
    [
      base,
      { ...base, currency: "USD" },
      { ...base, amountMinor: null },
      { ...base, wished: true },
      { ...base, purchasedOn: "2025-04-12" },
    ],
    2026,
    "CAD",
  );
  assert.equal(s.total, 2400);
  assert.equal(s.monthly[0], 2400);
  assert.equal(s.hours, 6);
  assert.equal(s.title, "Deal hunter");
  assert.equal(s.verdicts[0], 3);
  assert.equal(s.average, "—");
});
test("minor units follow currency precision and preserve free vs unknown", () => {
  assert.equal(minor("0", "JPY"), 0);
  assert.equal(minor("", "USD"), null);
  assert.equal(minor("1.235", "KWD"), 1235);
  assert.throws(() => minor("1.2", "JPY"));
});
