import { useEffect, useState } from "react";
import { apiFetch } from "../lib/apiClient";
import Select from "../components/Select";

// Monthly categories returned by GET /api/cost-of-living/:location
// (backend/src/services/costOfLivingService.js, CATEGORIES). Same data the
// Affordability Calculator uses, so the two pages always agree.
const CATEGORY_LABELS = {
  housing: "Housing",
  groceries: "Groceries",
  transport: "Transport",
  utilities: "Utilities",
  diningOut: "Dining out",
};

const CATEGORY_ORDER = ["housing", "groceries", "transport", "utilities", "diningOut"];

// lastUpdated is a plain "YYYY-MM-DD" date. new Date("2026-10-27") parses
// it as UTC midnight, which shows as the previous day in US time zones, so
// build the date from its parts in local time instead.
function formatLastUpdated(value) {
  const match = typeof value === "string" && value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function CostOfLivingPage() {
  const [locations, setLocations] = useState([]); // [{ name, slug, currency }]
  const [loadingReference, setLoadingReference] = useState(true);
  const [referenceError, setReferenceError] = useState(false);
  const [destination, setDestination] = useState("");
  const [status, setStatus] = useState("idle"); // idle | loading | found | not_found | error
  const [data, setData] = useState(null);

  useEffect(() => {
    async function loadLocations() {
      try {
        const result = await apiFetch("/api/cost-of-living");
        setLocations(result?.locations || []);
      } catch (err) {
        console.error("Failed to load cost-of-living locations:", err);
        setReferenceError(true);
      } finally {
        setLoadingReference(false);
      }
    }
    loadLocations();
  }, []);

  const countryOptions = locations
    .map((loc) => ({ value: loc.slug, label: loc.name }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const destinationName = locations.find((loc) => loc.slug === destination)?.name;

  async function handleDestinationChange(slug) {
    setDestination(slug);

    if (!slug) {
      setStatus("idle");
      setData(null);
      return;
    }

    setStatus("loading");
    setData(null);
    try {
      const result = await apiFetch(`/api/cost-of-living/${encodeURIComponent(slug)}`);
      setData(result);
      setStatus("found");
    } catch (err) {
      if (err.status === 404) {
        setStatus("not_found");
      } else {
        console.error("Cost-of-living lookup failed:", err);
        setStatus("error");
      }
    }
  }

  // Scale each category's bar relative to the highest amount for this
  // destination, so the breakdown is meaningful even though currencies and
  // absolute values differ country to country. Categories without a numeric
  // amount are skipped.
  const numericAmounts = data
    ? CATEGORY_ORDER.map((key) => data.monthlyEstimates?.[key]).filter(
        (amt) => typeof amt === "number",
      )
    : [];
  const maxAmount = numericAmounts.length > 0 ? Math.max(...numericAmounts) : 1;
  const monthlyTotal = numericAmounts.reduce((sum, amt) => sum + amt, 0);
  const lastUpdated = data ? formatLastUpdated(data.lastUpdated) : null;

  if (loadingReference) {
    return <p className="loading-message">Loading country data...</p>;
  }

  return (
    <div className="cost-of-living-page">
      <h1>Cost of Living</h1>
      <p>See a monthly cost breakdown for a destination before you commit to moving there.</p>

      {referenceError && (
        <p className="error-message" role="alert">
          Couldn't load the list of destinations. Try refreshing the page.
        </p>
      )}

      <div className="cost-of-living-select">
        <Select
          label="Destination country"
          placeholder="Select a country"
          value={destination}
          onChange={handleDestinationChange}
          options={countryOptions}
        />
      </div>

      {status === "loading" && <p className="loading-message">Loading cost data...</p>}

      {status === "not_found" && (
        <p className="placeholder-note">
          Cost-of-living data isn't available yet for {destinationName}.
        </p>
      )}

      {status === "error" && (
        <p className="error-message" role="alert">
          Couldn't load cost-of-living data. Try again.
        </p>
      )}

      {status === "found" && data && (
        <div className="cost-of-living-breakdown">
          {CATEGORY_ORDER.map((key) => {
            const amount = data.monthlyEstimates?.[key];
            if (typeof amount !== "number") return null;
            const barWidth = Math.round((amount / maxAmount) * 100);

            return (
              <div className="cost-of-living-row" key={key}>
                <div className="cost-of-living-row-label">
                  <span>{CATEGORY_LABELS[key]}</span>
                  <span className="cost-of-living-amount">
                    {data.currency} {amount} / month
                  </span>
                </div>
                <div className="cost-of-living-bar-track">
                  <div className="cost-of-living-bar-fill" style={{ width: `${barWidth}%` }} />
                </div>
              </div>
            );
          })}

          <div className="cost-of-living-row cost-of-living-total">
            <div className="cost-of-living-row-label">
              <span>Estimated total</span>
              <span className="cost-of-living-amount">
                {data.currency} {monthlyTotal} / month
              </span>
            </div>
          </div>

          {lastUpdated && (
            <p className="cost-of-living-note">
              Estimated monthly costs. Last updated {lastUpdated}.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
