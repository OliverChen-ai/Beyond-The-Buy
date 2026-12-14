export const dateOf = (r) => r.purchasedOn || r.createdAt.slice(0, 10);
export const digits = (c) =>
  new Intl.NumberFormat("en", {
    style: "currency",
    currency: c,
  }).resolvedOptions().maximumFractionDigits;
export function minor(value, c) {
  if (!value.trim()) return null;
  const d = digits(c);
  if (!/^\d+(\.\d+)?$/.test(value) || (value.split(".")[1]?.length || 0) > d)
    throw Error("Use up to " + d + " decimal places for " + c + ".");
  const n = Math.round(Number(value) * 10 ** d);
  if (!Number.isSafeInteger(n) || n > 1e12)
    throw Error("Enter a smaller amount.");
  return n;
}
export const money = (n, c) =>
  new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: c,
    currencyDisplay: "code",
  }).format(n / 10 ** digits(c));
export function summary(rows, year, c) {
  const games = rows.filter(
    (r) => !r.wished && dateOf(r).startsWith(String(year)),
  );
  const priced = games.filter((r) => r.currency === c && r.amountMinor != null);
  const monthly = Array(12).fill(0);
  for (const r of priced)
    monthly[Number(dateOf(r).slice(5, 7)) - 1] += r.amountMinor;
  const rated = games.filter((r) => r.ratingStars);
  const reasons = {};
  for (const r of games)
    if (r.motivation) reasons[r.motivation] = (reasons[r.motivation] || 0) + 1;
  const tags = Object.entries(reasons).sort((a, b) => b[1] - a[1]);
  const verdicts = [
    "worth_it",
    "somewhat",
    "not_worth_it",
    "not_sure",
    null,
  ].map((v) => games.filter((r) => (r.worthIt ?? null) === v).length);
  const finished = games.filter((r) => r.playStatus === "completed").length;
  const backlog = games.filter((r) => r.playStatus === "not_started");
  const hours = games.reduce((n, r) => n + (r.hours || 0), 0);
  const reason = tags[0]?.[0];
  let title = "Finding your style",
    note = "Log three purchases to see your pattern.";
  if (games.length >= 3) {
    if (finished >= games.length / 2) {
      title = "The finisher";
      note = finished + " of " + games.length + " games marked complete.";
    } else if (tags[0]?.[1] > games.length / 2) {
      title =
        {
          Sale: "Deal hunter",
          Impulse: "Spontaneous explorer",
          Friend: "Social player",
          Planned: "Thoughtful planner",
          "Art & story": "Story seeker",
        }[reason] || "Eclectic explorer";
      note =
        tags[0][1] +
        " of " +
        games.length +
        " purchases tagged “" +
        reason +
        "”.";
    } else if (backlog.length > games.length / 2) {
      title = "Shelf builder";
      note =
        backlog.length +
        " of " +
        games.length +
        " games are waiting for a first play.";
    } else {
      title = "The explorer";
      note =
        "Your games span a mix of play stages and purchase reasons. No single pattern dominates.";
    }
  }
  return {
    games,
    priced,
    monthly,
    total: monthly.reduce((a, b) => a + b, 0),
    tags,
    verdicts,
    finished,
    backlog,
    hours,
    title,
    note,
    average: rated.length
      ? (rated.reduce((n, r) => n + r.ratingStars, 0) / rated.length).toFixed(1)
      : "—",
    best: rated.sort((a, b) => b.ratingStars - a.ratingStars)[0],
  };
}
