"""
verify_visa_programs.py
Verifies the acceptance criteria for the seeded visa program data
(Canada/UK from TM08-21, Germany/Portugal from Sprint 4, Mexico/Spain
from TM08-92, Australia/Japan from TM08-101, Netherlands/New Zealand
from TM08-123):
  - At least 3 visa types are documented for CA and GB, and at least 2
    (tourist/visitor and student) for the other countries.
  - Each record includes eligibility, documents, processing time,
    fee, and validity duration.
  - processingTime is a structured object: {minDays, maxDays} as whole
    numbers with minDays <= maxDays. The original wording is kept in
    processingTimeNotes. If the source gave no number, both values can
    be left null (Firebase drops nulls, so it reads back as missing);
    that is reported as a warning, not a failure.
  - Each record cites a source URL and a lastVerified date.
  - A complete, correctly-typed record can be retrieved for every
    visa type entered.
  - No placeholder or lorem-ipsum values remain in submitted records.
USAGE:
    python verify_visa_programs.py --cred serviceAccountKey.json \
        --db-url https://daab-fcc5c-default-rtdb.firebaseio.com

    # check only specific countries:
    python verify_visa_programs.py --cred serviceAccountKey.json \
        --db-url https://daab-fcc5c-default-rtdb.firebaseio.com \
        --countries DE PT
"""
import argparse
import sys
import firebase_admin
from firebase_admin import credentials, db
REQUIRED_FIELDS = [
    "name",
    "category",
    "eligibilityCriteria",
    "requiredDocuments",
    "processingTimeNotes",
    "fees",
    "validityDuration",
    "sourceUrl",
    "lastVerified",
]
# Case-insensitive substrings that would indicate placeholder content
# slipped into a submitted record.
PLACEHOLDER_MARKERS = ["lorem ipsum", "todo", "tbd", "xxx", "placeholder", "n/a", "example.com"]
# CA/GB were seeded with 3 visa types; later countries only get tourist + student.
MIN_VISA_TYPES = {"CA": 3, "GB": 3}
DEFAULT_MIN_VISA_TYPES = 2
DEFAULT_COUNTRIES = ["CA", "GB", "DE", "PT", "MX", "ES", "AU", "JP", "NL", "NZ"]
def connect_firebase(cred_path: str, db_url: str) -> None:
    if not firebase_admin._apps:
        cred = credentials.Certificate(cred_path)
        firebase_admin.initialize_app(cred, {"databaseURL": db_url})
def contains_placeholder(value) -> bool:
    text = str(value).lower()
    return any(marker in text for marker in PLACEHOLDER_MARKERS)
def check_processing_time(record: dict) -> tuple[list[str], list[str]]:
    """Return (problems, warnings) for the structured processingTime field."""
    problems = []
    warnings = []
    pt = record.get("processingTime")

    # Firebase doesn't store nulls, so a record seeded with null min/max
    # comes back with no processingTime at all.
    if pt is None:
        warnings.append("no processingTime min/max stored (source gave no number); see processingTimeNotes")
        return problems, warnings

    if not isinstance(pt, dict):
        problems.append(f"processingTime should be an object with minDays and maxDays, got {pt!r}")
        return problems, warnings

    lo = pt.get("minDays")
    hi = pt.get("maxDays")
    if lo is None and hi is None:
        warnings.append("processingTime has no min/max values; see processingTimeNotes")
        return problems, warnings

    for name, value in (("minDays", lo), ("maxDays", hi)):
        if value is None:
            problems.append(f"processingTime.{name} is missing")
        elif isinstance(value, bool) or not isinstance(value, int):
            problems.append(f"processingTime.{name} must be a whole number, got {value!r}")
        elif value < 0:
            problems.append(f"processingTime.{name} can't be negative, got {value}")

    if not problems and lo > hi:
        problems.append(f"processingTime.minDays ({lo}) is greater than maxDays ({hi})")

    extra = set(pt.keys()) - {"minDays", "maxDays"}
    if extra:
        problems.append(f"unexpected key(s) in processingTime: {sorted(extra)}")

    return problems, warnings


def check_record(country: str, slug: str, record: dict) -> tuple[list[str], list[str]]:
    """Return (problems, warnings) for a single record (no problems = clean)."""
    problems = []
    warnings = []
    missing = [f for f in REQUIRED_FIELDS if f not in record or record[f] in (None, "", [])]
    if missing:
        problems.append(f"missing/empty field(s): {missing}")
    pt_problems, pt_warnings = check_processing_time(record)
    problems.extend(pt_problems)
    warnings.extend(pt_warnings)

    for field, value in record.items():
        if field == "processingTime":
            continue  # numbers only, checked above
        if isinstance(value, list):
            for item in value:
                if contains_placeholder(item):
                    problems.append(f"placeholder-looking text in {field}: {item!r}")
        elif contains_placeholder(value):
            problems.append(f"placeholder-looking text in {field}: {value!r}")
    if "sourceUrl" in record and not str(record["sourceUrl"]).startswith("http"):
        problems.append(f"sourceUrl doesn't look like a real URL: {record['sourceUrl']!r}")
    return problems, warnings
def main():
    parser = argparse.ArgumentParser(description="Verify seeded visa program data")
    parser.add_argument("--cred", required=True, help="Path to Firebase service account JSON")
    parser.add_argument("--db-url", required=True, help="Firebase RTDB URL")
    parser.add_argument(
        "--countries",
        nargs="+",
        default=DEFAULT_COUNTRIES,
        help="Country codes to check (default: CA GB DE PT MX ES AU JP NL NZ)",
    )
    args = parser.parse_args()
    connect_firebase(args.cred, args.db_url)
    print("Fetching countryVisaPrograms/ ...")
    all_programs = db.reference("countryVisaPrograms").get()
    if not all_programs:
        sys.exit("[FAIL] countryVisaPrograms/ is empty or missing")
    overall_ok = True
    for country in args.countries:
        programs = all_programs.get(country)
        print(f"\n--- {country} ---")
        if not programs:
            print(f"  [FAIL] no visa programs found for {country}")
            overall_ok = False
            continue
        count = len(programs)
        minimum = MIN_VISA_TYPES.get(country, DEFAULT_MIN_VISA_TYPES)
        if count < minimum:
            print(f"  [FAIL] only {count} visa type(s) found, need at least {minimum}")
            overall_ok = False
        else:
            print(f"  [OK] {count} visa type(s) found: {', '.join(programs.keys())}")
        for slug, record in programs.items():
            problems, warnings = check_record(country, slug, record)
            for w in warnings:
                print(f"  [WARN] {slug}: {w}")
            if problems:
                overall_ok = False
                print(f"  [FAIL] {slug}:")
                for p in problems:
                    print(f"      - {p}")
            else:
                print(f"  [OK] {slug}: all required fields present, no placeholder text detected")
                print(
                    f"       name={record['name']!r}, "
                    f"processingTime={record.get('processingTime')!r}, "
                    f"fees={record['fees']!r}, "
                    f"lastVerified={record['lastVerified']!r}"
                )
    print("\n--- Summary ---")
    print("ALL CHECKS PASSED" if overall_ok else "SOME CHECKS FAILED")
    sys.exit(0 if overall_ok else 1)
if __name__ == "__main__":
    main()