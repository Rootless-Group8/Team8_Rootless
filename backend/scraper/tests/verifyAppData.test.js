const test = require("node:test");
const assert = require("node:assert/strict");
const { checkPairs, formatSummary, parseArgs, toDate } = require("../verifyAppData");

const NOW = new Date("2026-12-02T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;

function reader(records) {
  return async (origin, destination) => records[`${origin}/${destination}`] ?? null;
}

test("parseArgs reads pairs and max age", () => {
  const args = parseArgs(["--pairs", "US:GB,CA:JP", "--max-age-hours", "3"]);
  assert.deepEqual(args.pairs, [
    { origin: "US", destination: "GB" },
    { origin: "CA", destination: "JP" },
  ]);
  assert.equal(args.maxAgeHours, 3);
  assert.equal(parseArgs(["--pairs", "US:GB"]).maxAgeHours, 6);
});

test("toDate accepts ISO strings and ms timestamps, rejects junk", () => {
  assert.equal(toDate("2026-12-01T19:50:28.609Z").toISOString(), "2026-12-01T19:50:28.609Z");
  assert.equal(toDate(1789611086781).getTime(), 1789611086781);
  assert.equal(toDate(""), null);
  assert.equal(toDate(undefined), null);
  assert.equal(toDate("not a date"), null);
});

test("a recently verified record counts as updated", async () => {
  const [r] = await checkPairs(
    [{ origin: "US", destination: "DE" }],
    reader({ "US/DE": { lastVerifiedAt: new Date(NOW - 10 * 60 * 1000).toISOString(), requirementType: "visa_free", verifiedBy: "scraper:eur-lex.europa.eu" } }),
    { now: NOW, maxAgeHours: 6 }
  );
  assert.equal(r.status, "updated");
  assert.equal(r.requirementType, "visa_free");
  assert.equal(r.verifiedBy, "scraper:eur-lex.europa.eu");
});

test("an old record counts as stale, including old ms timestamps", async () => {
  const results = await checkPairs(
    [
      { origin: "US", destination: "GB" },
      { origin: "CA", destination: "GB" },
    ],
    reader({
      "US/GB": { lastVerifiedAt: new Date(NOW - 30 * HOUR).toISOString() },
      "CA/GB": { lastVerifiedAt: 1789611086781 },
    }),
    { now: NOW, maxAgeHours: 6 }
  );
  assert.deepEqual(results.map((r) => r.status), ["stale", "stale"]);
});

test("a record with no usable lastVerifiedAt counts as stale", async () => {
  const [r] = await checkPairs([{ origin: "US", destination: "JP" }], reader({ "US/JP": { requirementType: "visa_free" } }), {
    now: NOW,
    maxAgeHours: 6,
  });
  assert.equal(r.status, "stale");
  assert.equal(r.lastVerifiedAt, null);
});

test("a pair with no record at all counts as missing", async () => {
  const [r] = await checkPairs([{ origin: "CA", destination: "PT" }], reader({}), { now: NOW, maxAgeHours: 6 });
  assert.equal(r.status, "missing");
});

test("formatSummary lists every pair with a count", () => {
  const text = formatSummary(
    [
      { origin: "US", destination: "DE", status: "updated", lastVerifiedAt: "2026-12-02T11:50:00.000Z", requirementType: "visa_free", verifiedBy: "scraper:eur-lex.europa.eu" },
      { origin: "CA", destination: "PT", status: "missing", lastVerifiedAt: null, requirementType: null, verifiedBy: null },
    ],
    6
  );
  assert.match(text, /1 of 2 pairs were updated in the last 6 hours/);
  assert.match(text, /\| US → DE \| ✅ updated \| visa_free \|/);
  assert.match(text, /\| CA → PT \| ❌ missing \| — \|/);
});
