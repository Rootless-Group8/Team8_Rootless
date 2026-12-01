/**
 * appPublisher.js
 *
 * Publishes scraper results to the place the app actually reads them:
 * the Realtime Database at requirements/{passport}/{destination}, which
 * the Visa Explorer and Visa Comparison pages load directly.
 *
 * For every OK result:
 *   - the record's requirementType, maxStayDays, sourceUrl and
 *     lastVerifiedAt are written, keeping any other fields already
 *     there (for example hand-written notes)
 *   - if the answer differs from what the app showed before, or the pair
 *     is new, a record goes to the Firestore "policyChanges" collection
 *     with the old and new answer, status "pending_review", so someone
 *     can double-check it
 *
 * Results that are missing, unclear or errored are never published, so
 * a bad scrape leaves the app's current answer (and its last verified
 * date) as it was.
 *
 * Needs FIREBASE_SERVICE_ACCOUNT and FIREBASE_DATABASE_URL. Without
 * them it logs a warning and skips, like firestoreWriter.js.
 */

const admin = require("firebase-admin");
const { RecordStatus } = require("./models");
const { getAdminApp } = require("./firestoreWriter");
const { logger } = require("./logger");

const REQUIREMENTS_PATH = "requirements";
const CHANGES_COLLECTION = "policyChanges";
const DAYS_PER_UNIT = { day: 1, week: 7, month: 30, year: 365 };

/**
 * Turns an adapter's free-text stay ("3 months per visit", "90 days in
 * any 180-day period") into a number of days. Returns null when there is
 * no clear number, e.g. "unlimited (EU freedom of movement)".
 */
function parseMaxStayDays(raw) {
  if (!raw || /unlimited/i.test(raw)) return null;
  const match = /(\d+)\s*-?\s*(day|week|month|year)s?/i.exec(raw);
  if (!match) return null;
  return Number(match[1]) * DAYS_PER_UNIT[match[2].toLowerCase()];
}

function isPublishable(record) {
  return (
    record.status === RecordStatus.OK &&
    Boolean(record.requirementType) &&
    Boolean(record.originCountry) &&
    Boolean(record.destinationCountry) &&
    record.originCountry !== record.destinationCountry
  );
}

/**
 * Works out what to write for one OK record, given what the app has now.
 *
 * @param {object} record VisaRequirement from models.js
 * @param {object|null} existing current requirements/{o}/{d} value
 * @param {string} nowIso timestamp for lastVerifiedAt
 * @returns {{ next: object, change: object|null }}
 */
function buildUpdate(record, existing, nowIso) {
  const parsedStay = parseMaxStayDays(record.maxStayDuration);
  const before = existing || null;

  const next = {
    ...(before || {}),
    requirementType: record.requirementType,
    maxStayDays: parsedStay != null ? parsedStay : before && before.maxStayDays != null ? before.maxStayDays : null,
    sourceUrl: record.sourceUrl || (before && before.sourceUrl) || null,
    lastVerifiedAt: nowIso,
    verifiedBy: `scraper:${record.sourceName || "unknown"}`,
  };
  if (next.notes == null) next.notes = "";

  // The page shows maxStayRaw instead of maxStayDays when both exist, so a
  // stale hand-written stay must go when the scraper finds a new number.
  const stayChanged = parsedStay != null && (!before || before.maxStayDays !== parsedStay);
  if (stayChanged && before && before.maxStayRaw != null) next.maxStayRaw = null;

  const typeChanged = !before || before.requirementType !== next.requirementType;

  let change = null;
  if (!before || typeChanged || stayChanged) {
    change = {
      origin: record.originCountry,
      destination: record.destinationCountry,
      kind: before ? "changed" : "added",
      before: before
        ? { requirementType: before.requirementType || null, maxStayDays: before.maxStayDays != null ? before.maxStayDays : null }
        : null,
      after: { requirementType: next.requirementType, maxStayDays: next.maxStayDays },
      sourceUrl: next.sourceUrl,
      sourceName: record.sourceName || null,
      scraperNotes: record.notes || null,
      detectedAt: nowIso,
      status: "pending_review",
    };
  }

  return { next, change };
}

/**
 * Publishes OK records to the app. The database handles are injectable
 * for tests; normally they come from the shared Firebase Admin app.
 *
 * @returns {Promise<{skipped: boolean, published: number, added: number, changed: number, unchanged: number, notPublishable: number}>}
 */
async function publishToApp(records, { rtdb, firestore, now = () => new Date() } = {}) {
  const summary = { skipped: false, published: 0, added: 0, changed: 0, unchanged: 0, notPublishable: 0 };

  if (!rtdb || !firestore) {
    const app = getAdminApp();
    if (!app || !process.env.FIREBASE_DATABASE_URL) {
      logger.warn(
        "FIREBASE_SERVICE_ACCOUNT or FIREBASE_DATABASE_URL not set -- skipping publish to the app's Realtime Database."
      );
      return { ...summary, skipped: true };
    }
    rtdb = rtdb || app.database();
    firestore = firestore || app.firestore();
  }

  const nowIso = now().toISOString();
  const updates = {};
  const changes = [];

  for (const record of records) {
    if (!isPublishable(record)) {
      summary.notPublishable += 1;
      continue;
    }
    const path = `${REQUIREMENTS_PATH}/${record.originCountry}/${record.destinationCountry}`;
    const snap = await rtdb.ref(path).once("value");
    const { next, change } = buildUpdate(record, snap.val(), nowIso);

    updates[path] = next;
    summary.published += 1;
    if (!change) summary.unchanged += 1;
    else {
      summary[change.kind] += 1;
      changes.push(change);
    }
  }

  // Log changes before publishing them, so a change can never reach the
  // app without a review record.
  if (changes.length > 0) {
    const batch = firestore.batch();
    for (const change of changes) {
      batch.set(firestore.collection(CHANGES_COLLECTION).doc(), {
        ...change,
        detectedAt: admin.firestore.Timestamp.fromDate(new Date(change.detectedAt)),
      });
    }
    await batch.commit();
    for (const change of changes) {
      const b = change.before ? `${change.before.requirementType}/${change.before.maxStayDays}d` : "nothing";
      logger.warn(
        `Policy ${change.kind}: ${change.origin} -> ${change.destination} ${b} => ${change.after.requirementType}/${change.after.maxStayDays}d (logged to ${CHANGES_COLLECTION} for review)`
      );
    }
  }

  if (summary.published > 0) {
    await rtdb.ref().update(updates);
  }

  logger.info(`Published ${summary.published} record(s) to the app's Realtime Database`, summary);
  return summary;
}

module.exports = { publishToApp, buildUpdate, parseMaxStayDays, isPublishable };
