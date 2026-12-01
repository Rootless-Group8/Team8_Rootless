const test = require("node:test");
const assert = require("node:assert/strict");
const cheerio = require("cheerio");
const { publishToApp, buildUpdate, parseMaxStayDays } = require("../appPublisher");
const { createVisaRequirement, RecordStatus, RequirementType } = require("../models");
const { parseResultPage } = require("../sources/govUk");

const NOW = new Date("2026-12-01T12:00:00.000Z");

// Minimal stand-ins for the Realtime Database and Firestore.
function fakeRtdb(initial = {}) {
  const data = JSON.parse(JSON.stringify(initial));
  const get = (path) => path.split("/").reduce((node, key) => (node == null ? null : node[key] ?? null), data);
  const updates = [];
  return {
    data,
    updates,
    ref(path) {
      return {
        once: async () => ({ val: () => (path ? get(path) : data) }),
        update: async (u) => updates.push(u),
      };
    },
  };
}
function fakeFirestore() {
  const written = [];
  return {
    written,
    collection: (name) => ({ doc: () => ({ name }) }),
    batch: () => {
      const pending = [];
      return { set: (ref, doc) => pending.push({ collection: ref.name, doc }), commit: async () => written.push(...pending) };
    },
  };
}
const ok = (fields) =>
  createVisaRequirement({ sourceName: "test.gov", sourceUrl: "https://example.gov/page", status: RecordStatus.OK, ...fields });

test("parseMaxStayDays reads the adapters' stay text", () => {
  assert.equal(parseMaxStayDays("90 days in any 180-day period"), 90);
  assert.equal(parseMaxStayDays("3 months per visit, valid 12 months multiple entry"), 90);
  assert.equal(parseMaxStayDays("6 months"), 180);
  assert.equal(parseMaxStayDays("unlimited (EU freedom of movement)"), null);
  assert.equal(parseMaxStayDays(null), null);
});

test("an unchanged answer only refreshes lastVerifiedAt and keeps hand-written fields", () => {
  const existing = { requirementType: "eta", maxStayDays: 90, notes: "eTA plus a Visitor Levy fee required." };
  const { next, change } = buildUpdate(
    ok({ originCountry: "CA", destinationCountry: "NZ", requirementType: "eta", maxStayDuration: "3 months" }),
    existing,
    NOW.toISOString()
  );
  assert.equal(change, null);
  assert.equal(next.notes, existing.notes);
  assert.equal(next.maxStayDays, 90);
  assert.equal(next.lastVerifiedAt, NOW.toISOString());
  assert.equal(next.sourceUrl, "https://example.gov/page");
});

test("no stay from the scraper keeps the existing maxStayDays", () => {
  const { next, change } = buildUpdate(
    ok({ originCountry: "CA", destinationCountry: "GB", requirementType: "eta" }),
    { requirementType: "eta", maxStayDays: 180, notes: "ETA valid for 2 years." },
    NOW.toISOString()
  );
  assert.equal(change, null);
  assert.equal(next.maxStayDays, 180);
});

test("a changed category is logged with before and after", () => {
  const { next, change } = buildUpdate(
    ok({ originCountry: "CA", destinationCountry: "JP", requirementType: "visa_required" }),
    { requirementType: "visa_free", maxStayDays: 90 },
    NOW.toISOString()
  );
  assert.equal(next.requirementType, "visa_required");
  assert.equal(change.kind, "changed");
  assert.deepEqual(change.before, { requirementType: "visa_free", maxStayDays: 90 });
  assert.deepEqual(change.after, { requirementType: "visa_required", maxStayDays: 90 });
  assert.equal(change.status, "pending_review");
});

test("a new stay length replaces a stale maxStayRaw", () => {
  const { next, change } = buildUpdate(
    ok({ originCountry: "GB", destinationCountry: "NZ", requirementType: "eta", maxStayDuration: "6 months" }),
    { requirementType: "eta", maxStayDays: 90, maxStayRaw: "3 months" },
    NOW.toISOString()
  );
  assert.equal(change.kind, "changed");
  assert.equal(next.maxStayDays, 180);
  assert.equal(next.maxStayRaw, null);
});

test("publishToApp writes OK records, logs changes and skips everything else", async () => {
  const rtdb = fakeRtdb({ requirements: { CA: { JP: { requirementType: "visa_free", maxStayDays: 90, notes: "" } } } });
  const firestore = fakeFirestore();
  const records = [
    ok({ originCountry: "CA", destinationCountry: "JP", requirementType: "visa_free", maxStayDuration: "90 days" }),
    ok({ originCountry: "GB", destinationCountry: "CA", requirementType: "eta" }),
    createVisaRequirement({ originCountry: "MX", destinationCountry: "AU", status: RecordStatus.UNCLEAR }),
    ok({ originCountry: "JP", destinationCountry: "MX", requirementType: null }),
  ];

  const summary = await publishToApp(records, { rtdb, firestore, now: () => NOW });

  assert.deepEqual(summary, { skipped: false, published: 2, added: 1, changed: 0, unchanged: 1, notPublishable: 2 });
  assert.equal(rtdb.updates.length, 1);
  assert.deepEqual(Object.keys(rtdb.updates[0]).sort(), ["requirements/CA/JP", "requirements/GB/CA"]);
  assert.equal(rtdb.updates[0]["requirements/GB/CA"].requirementType, "eta");
  assert.equal(rtdb.updates[0]["requirements/GB/CA"].notes, "");
  assert.ok(!JSON.stringify(rtdb.updates[0]).includes("undefined"));
  assert.equal(firestore.written.length, 1);
  assert.equal(firestore.written[0].collection, "policyChanges");
  assert.equal(firestore.written[0].doc.kind, "added");
  assert.equal(firestore.written[0].doc.origin, "GB");
});

test("publishToApp writes nothing when no record is publishable", async () => {
  const rtdb = fakeRtdb();
  const firestore = fakeFirestore();
  const summary = await publishToApp(
    [createVisaRequirement({ originCountry: "MX", destinationCountry: "AU", status: RecordStatus.ERROR })],
    { rtdb, firestore, now: () => NOW }
  );
  assert.equal(summary.published, 0);
  assert.equal(rtdb.updates.length, 0);
  assert.equal(firestore.written.length, 0);
});

function govUkResult(heading) {
  return cheerio.load(`<html><head><title>Check if you need a UK visa: Information based on your answers</title></head>
    <body><main id="content"><h1>Check if you need a UK visa</h1><h2>${heading}</h2><ul><li>valid passport</li></ul></main></body></html>`);
}

test("gov.uk: an ETA result is an ETA, not visa required", () => {
  const r = parseResultPage(govUkResult("You'll need an electronic travel authorisation (ETA) to visit the UK"), "u");
  assert.equal(r.requirementType, RequirementType.ETA);
});

test("gov.uk: a visa result is visa required", () => {
  const r = parseResultPage(govUkResult("You'll need a visa to come to the UK"), "u");
  assert.equal(r.requirementType, RequirementType.VISA_REQUIRED);
});

test("gov.uk: no visa needed is visa free", () => {
  const r = parseResultPage(govUkResult("You will not need a visa to come to the UK"), "u");
  assert.equal(r.requirementType, RequirementType.VISA_FREE);
});
