import { ref, get } from "firebase/database";
import { rtdb } from "../firebase/config";

// The countries Rootless has data for, shared by the Visa Explorer, Visa
// Comparison, profile setup and the Visa Life Planner.
//
// Tourist data (requirements/{passport}/{destination}) is only seeded for
// US and Canadian passports, so passport pickers offer just those two
// rather than listing every country and then telling most people there's
// no data.
export const SUPPORTED_PASSPORTS = ["US", "CA"];

// Countries with detailed student visa programs in countryVisaPrograms/.
// Keep this in sync with backend/seed/verify_visa_programs.py's
// DEFAULT_COUNTRIES when a new country is seeded.
export const STUDENT_DESTINATIONS = ["AU", "CA", "DE", "ES", "GB", "JP", "MX", "NL", "NZ", "PT"];

// [{ value, label }] for the given ISO codes, sorted by country name.
// Codes missing from the countries table fall back to the code itself.
export function toCountryOptions(countries, codes = Object.keys(countries)) {
  return codes
    .map((code) => ({ value: code, label: countries[code]?.name || code }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Whole days from today (local) to a YYYY-MM-DD date. Negative when the
// date has passed.
export function daysUntil(isoDate, now = new Date()) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / DAY_MS);
}

// "Dec 25, 2026" for a YYYY-MM-DD date, without timezone drift.
export function formatIsoDate(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Older life events and profiles stored countries as free text ("Canada").
// Returns the ISO code for a code or an exact country name, or "" when it
// can't be matched.
export function toCountryCode(value, countries) {
  if (typeof value !== "string" || !value.trim()) return "";
  const text = value.trim();
  if (countries[text.toUpperCase()]) return text.toUpperCase();
  const match = Object.entries(countries).find(
    ([, c]) => c.name?.toLowerCase() === text.toLowerCase(),
  );
  return match ? match[0] : "";
}

const PROGRAM_CATEGORIES = ["tourist_visitor", "student"];

// Tourist and student programs for one country from
// countryVisaPrograms/{code}, as [{ value: programKey, label: name }].
// Work visas are left out since the app only covers tourist and student.
export async function loadVisaPrograms(code) {
  const snap = await get(ref(rtdb, `countryVisaPrograms/${code}`));
  const programs = snap.val() || {};
  return Object.entries(programs)
    .filter(([, p]) => PROGRAM_CATEGORIES.includes(p.category))
    .map(([key, p]) => ({ value: key, label: p.name || key }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
