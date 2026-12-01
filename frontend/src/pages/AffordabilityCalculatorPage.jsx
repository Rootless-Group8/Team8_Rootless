import { useEffect, useState } from "react";
import { apiFetch } from "../lib/apiClient";
import FormContainer from "../components/FormContainer";
import Select from "../components/Select";
import TextInput from "../components/TextInput";
import Button from "../components/Button";
import ProgressIndicator from "../components/ProgressIndicator";
import "./AffordabilityCalculatorPage.css";

// Monthly categories returned by GET /api/cost-of-living/:location
// (backend/src/services/costOfLivingService.js, CATEGORIES).
const CATEGORY_LABELS = {
  housing: "Housing",
  groceries: "Groceries",
  transport: "Transport",
  utilities: "Utilities",
  diningOut: "Dining out",
};
const CATEGORY_ORDER = ["housing", "groceries", "transport", "utilities", "diningOut"];

const VISA_TYPES = [
  { value: "tourist", label: "Tourist / Visitor" },
  { value: "student", label: "Student" },
];

/**
 * AffordabilityCalculatorPage
 * Lets a user estimate whether their budget (tourist) or available
 * funds (student) realistically covers the cost of their trip or
 * move, using the cost-of-living estimates served by the backend at
 * /api/cost-of-living (costOfLivingEstimates in the Realtime Database).
 * The destination list comes from that same endpoint, so it only offers
 * the countries Rootless supports and that actually have cost data.
 *
 * For student visas, this estimate can also double as a rough gut
 * check against the "proof of funds" requirement many countries have
 * — it is NOT an official calculation and says so on screen.
 *
 * This is a self-contained page (handles its own data fetching, same
 * pattern as CostOfLivingPage), so there's nothing to import it with
 * beyond the component itself.
 *
 * ---- Usage example ----
 *
 *   import AffordabilityCalculatorPage from "./pages/AffordabilityCalculatorPage";
 *
 *   <Route path="/affordability" element={<AffordabilityCalculatorPage />} />
 */
export default function AffordabilityCalculatorPage() {
  const [locations, setLocations] = useState([]); // [{ name, slug, currency }]
  const [loadingReference, setLoadingReference] = useState(true);
  const [referenceError, setReferenceError] = useState(false);

  const [destination, setDestination] = useState("");
  const [visaType, setVisaType] = useState("");
  const [budget, setBudget] = useState("");
  const [tripDays, setTripDays] = useState("");
  const [durationMonths, setDurationMonths] = useState("");
  const [tuition, setTuition] = useState("");

  const [costStatus, setCostStatus] = useState("idle"); // idle | loading | found | not_found | error
  const [costData, setCostData] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    async function loadLocations() {
      try {
        const data = await apiFetch("/api/cost-of-living");
        setLocations(data?.locations || []);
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

  const destinationLocation = locations.find((loc) => loc.slug === destination);
  const destinationName = destinationLocation?.name;
  // Estimates are in the destination's local currency, so money inputs
  // must be entered in that same currency for the comparison to be valid.
  const currency = costData?.currency || destinationLocation?.currency;
  const currencySuffix = currency ? ` (${currency})` : "";

  async function handleDestinationChange(slug) {
    setDestination(slug);
    setResult(null);

    if (!slug) {
      setCostStatus("idle");
      setCostData(null);
      return;
    }

    setCostStatus("loading");
    setCostData(null);
    try {
      const data = await apiFetch(`/api/cost-of-living/${encodeURIComponent(slug)}`);
      setCostData(data);
      setCostStatus("found");
    } catch (err) {
      if (err.status === 404) {
        setCostStatus("not_found");
      } else {
        console.error("Cost-of-living lookup failed:", err);
        setCostStatus("error");
      }
    }
  }

  function handleCalculate(e) {
    e.preventDefault();
    if (!costData || !visaType || !budget) return;

    const monthlyTotal = CATEGORY_ORDER.reduce((sum, key) => {
      const amount = costData.monthlyEstimates?.[key];
      return typeof amount === "number" ? sum + amount : sum;
    }, 0);

    let estimatedCost;
    if (visaType === "tourist") {
      const days = Number(tripDays) || 0;
      estimatedCost = (monthlyTotal / 30) * days;
    } else {
      const months = Number(durationMonths) || 0;
      estimatedCost = monthlyTotal * months + (Number(tuition) || 0);
    }

    const budgetNum = Number(budget) || 0;
    setResult({
      estimatedCost: Math.round(estimatedCost),
      budget: budgetNum,
      covered: budgetNum >= estimatedCost,
      currency: costData.currency,
    });
  }

  const canCalculate =
    destination &&
    visaType &&
    budget &&
    costStatus === "found" &&
    (visaType === "tourist" ? tripDays : durationMonths);

  if (loadingReference) {
    return (
      <div className="affordability-page">
        <ProgressIndicator label="Loading country data..." />
      </div>
    );
  }

  return (
    <div className="affordability-page">
      {/* Accessibility fix: this page had no <h1> at all — FormContainer's
          title renders as an <h2> (correct for a form embedded in a page
          that provides its own <h1> elsewhere, same pattern LoginPage and
          RegistrationPage already follow), but this page never added that
          outer heading, leaving no top-level heading for screen-reader
          users navigating by heading structure. */}
      <h1>Affordability Calculator</h1>
      {referenceError && (
        <p className="error-message" role="alert">
          Couldn't load the list of destinations. Try refreshing the page.
        </p>
      )}
      <FormContainer
        title="Affordability calculator"
        description="Estimate what a trip or move will cost and see whether your budget covers it."
        onSubmit={handleCalculate}
      >
        <Select
          label="Destination country"
          placeholder="Select a country"
          value={destination}
          onChange={handleDestinationChange}
          options={countryOptions}
        />

        <Select
          label="Visa type"
          placeholder="Select a visa type"
          value={visaType}
          onChange={setVisaType}
          options={VISA_TYPES}
        />

        {visaType === "tourist" && (
          <TextInput
            label="Trip length (days)"
            type="number"
            placeholder="e.g. 14"
            value={tripDays}
            onChange={setTripDays}
          />
        )}

        {visaType === "student" && (
          <>
            <TextInput
              label="Program length (months)"
              type="number"
              placeholder="e.g. 10"
              value={durationMonths}
              onChange={setDurationMonths}
            />
            <TextInput
              label={currency ? `Tuition (${currency}, optional)` : "Tuition (optional)"}
              type="number"
              placeholder="e.g. 8000"
              value={tuition}
              onChange={setTuition}
            />
          </>
        )}

        <TextInput
          label={`${visaType === "student" ? "Available funds" : "Your budget"}${currencySuffix}`}
          type="number"
          placeholder="e.g. 3000"
          value={budget}
          onChange={setBudget}
        />

        <Button label="Calculate" type="submit" disabled={!canCalculate} />
      </FormContainer>

      <div className="affordability-results">
        {costStatus === "loading" && <ProgressIndicator label="Loading cost data..." />}

        {costStatus === "not_found" && destination && (
          <p className="placeholder-note">
            Cost-of-living data isn't available yet for {destinationName}.
          </p>
        )}

        {costStatus === "error" && (
          <p className="error-message" role="alert">
            Couldn't load cost-of-living data. Try again.
          </p>
        )}

        {!result && costStatus === "found" && (
          <p className="placeholder-note">Fill in the form and calculate to see your estimate.</p>
        )}

        {result && (
          <div className="affordability-result-card">
            <h2>Estimated cost breakdown</h2>
            <ul className="affordability-breakdown-list">
              {CATEGORY_ORDER.map((key) => {
                const amount = costData.monthlyEstimates?.[key];
                if (typeof amount !== "number") return null;
                return (
                  <li key={key}>
                    <span>{CATEGORY_LABELS[key]}</span>
                    <span>
                      {costData.currency} {amount} / month
                    </span>
                  </li>
                );
              })}
              {visaType === "student" && Number(tuition) > 0 && (
                <li>
                  <span>Tuition</span>
                  <span>
                    {costData.currency} {tuition}
                  </span>
                </li>
              )}
            </ul>

            <p className="affordability-total">
              Estimated total: {result.currency} {result.estimatedCost}
            </p>

            <p
              className={`affordability-verdict ${
                result.covered ? "affordability-verdict--covered" : "affordability-verdict--short"
              }`}
            >
              {result.covered
                ? "Your budget covers this estimate."
                : `You may be short by ${result.currency} ${result.estimatedCost - result.budget}.`}
            </p>

            {visaType === "student" && (
              <p className="affordability-disclaimer">
                This is a rough estimate, not an official proof-of-funds calculation. Always
                check the destination's actual visa requirements.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
