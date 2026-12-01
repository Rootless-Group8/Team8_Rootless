/**
 * verifyAppData.js
 *
 * Checks that the scraper's results actually reached the app. For every
 * passport/destination pair it reads requirements/{passport}/{destination}
 * from the Realtime Database -- the same record Visa Explorer and Visa
 * Comparison show -- and checks that its lastVerifiedAt is recent.
 *
 * Runs as the last step of the Visa Scraper workflow. If any pair is
 * missing or wasn't updated, it exits with code 1, so the GitHub Actions
 * run fails and GitHub emails the team, instead of the app quietly
 * showing old answers. A table of every pair goes to the run's summary
 * page.
 *
 * Usage:
 *   node verifyAppData.js --pairs US:GB,CA:JP [--max-age-hours 6]
 *
 * A pair counts as updated when lastVerifiedAt is within --max-age-hours
 * (default 6) of now. The scrape runs a few minutes earlier in the same
 * job, so anything older than that was not refreshed by this run.
 *
 * Read-only: it never writes to the database. Needs the same
 * FIREBASE_SERVICE_ACCOUNT and FIREBASE_DATABASE_URL as the scraper.
 */

const fs = require("fs");
const { getAdminApp, closeFirebase } = require("./firestoreWriter");
const { logger } = require("./logger");

const REQUIREMENTS_PATH = "requirements";
const DEFAULT_MAX_AGE_HOURS = 6;

function parseArgs(argv) {
  const args = { pairs: [], maxAgeHours: DEFAULT_MAX_AGE_HOURS };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--pairs" && argv[i + 1]) {
      args.pairs = argv[i + 1]
        .split(",")
        .filter(Boolean)
        .map((pairStr) => {
          const [origin, destination] = pairStr.split(":");
          return { origin, destination };
        });
      i++;
    } else if (argv[i] === "--max-age-hours" && argv[i + 1]) {
      args.maxAgeHours = Number(argv[i + 1]);
      i++;
    }
  }
  return args;
}

// lastVerifiedAt is an ISO string from the scraper, or a ms timestamp in
// older hand-imported records. Returns a Date, or null if unusable.
function toDate(value) {
  if (value === undefined || value === null || value === "") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Checks each pair's record. Pure apart from readRecord, so tests can pass
 * a stand-in for the database.
 *
 * @param {Array<{origin: string, destination: string}>} pairs
 * @param {(origin: string, destination: string) => Promise<object|null>} readRecord
 * @param {{now: Date, maxAgeHours: number}} options
 * @returns {Promise<Array<{origin, destination, status: "updated"|"stale"|"missing", lastVerifiedAt: string|null, requirementType: string|null, verifiedBy: string|null}>>}
 */
async function checkPairs(pairs, readRecord, { now, maxAgeHours }) {
  const cutoff = now.getTime() - maxAgeHours * 60 * 60 * 1000;
  const results = [];

  for (const { origin, destination } of pairs) {
    const record = await readRecord(origin, destination);
    const verifiedAt = toDate(record && record.lastVerifiedAt);
    let status;
    if (!record) status = "missing";
    else if (!verifiedAt || verifiedAt.getTime() < cutoff) status = "stale";
    else status = "updated";

    results.push({
      origin,
      destination,
      status,
      lastVerifiedAt: verifiedAt ? verifiedAt.toISOString() : null,
      requirementType: (record && record.requirementType) || null,
      verifiedBy: (record && record.verifiedBy) || null,
    });
  }

  return results;
}

function formatSummary(results, maxAgeHours) {
  const updated = results.filter((r) => r.status === "updated").length;
  const icon = { updated: "✅", stale: "⚠️", missing: "❌" };
  const lines = [
    "## Visa data in the app",
    "",
    `${updated} of ${results.length} pairs were updated in the last ${maxAgeHours} hours.`,
    "",
    "| Pair | Status | Visa type | Last verified | Source |",
    "| --- | --- | --- | --- | --- |",
    ...results.map(
      (r) =>
        `| ${r.origin} → ${r.destination} | ${icon[r.status]} ${r.status} | ${r.requirementType || "—"} | ${
          r.lastVerifiedAt || "—"
        } | ${r.verifiedBy || "—"} |`
    ),
  ];
  return lines.join("\n") + "\n";
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.pairs.length === 0) {
    logger.error("No --pairs provided. Example: node verifyAppData.js --pairs US:GB,CA:JP");
    process.exitCode = 1;
    return;
  }

  const app = getAdminApp();
  if (!app || !process.env.FIREBASE_DATABASE_URL) {
    logger.error("FIREBASE_SERVICE_ACCOUNT or FIREBASE_DATABASE_URL not set -- can't check the app's data.");
    process.exitCode = 1;
    return;
  }

  try {
    const db = app.database();
    const readRecord = async (origin, destination) => {
      const snap = await db.ref(`${REQUIREMENTS_PATH}/${origin}/${destination}`).once("value");
      return snap.val();
    };

    const results = await checkPairs(args.pairs, readRecord, {
      now: new Date(),
      maxAgeHours: args.maxAgeHours,
    });

    const summary = formatSummary(results, args.maxAgeHours);
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    }

    const notUpdated = results.filter((r) => r.status !== "updated");
    for (const r of notUpdated) {
      logger.error(`${r.origin} -> ${r.destination}: ${r.status} in the app (last verified ${r.lastVerifiedAt || "never"})`);
    }

    if (notUpdated.length > 0) {
      logger.error(
        `${notUpdated.length} of ${results.length} pair(s) were not updated in the app. Check the scrape step's log for these pairs.`
      );
      process.exitCode = 1;
    } else {
      logger.info(`All ${results.length} pair(s) were updated in the app.`);
    }
  } finally {
    await closeFirebase();
  }
}

if (require.main === module) {
  main().catch((err) => {
    logger.error("Checking the app's data failed", { error: err.message });
    process.exitCode = 1;
  });
}

module.exports = { checkPairs, formatSummary, parseArgs, toDate };
