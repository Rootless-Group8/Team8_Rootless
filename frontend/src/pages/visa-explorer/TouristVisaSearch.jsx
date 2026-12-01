import { useState } from "react";
import { ref, get } from "firebase/database";
import { rtdb } from "../../firebase/config";
import Select from "../../components/Select";
import Button from "../../components/Button";
import SourceCitation from "../../components/SourceCitation";
import { SUPPORTED_PASSPORTS, toCountryOptions } from "../../lib/visaScope";

// Tourist tab: entry rules for a short visit, read from
// requirements/{passport}/{destination}. US and Canadian passports only,
// any destination.
export default function TouristVisaSearch({ countries, visaTypes }) {
  const [nationality, setNationality] = useState("");
  const [destination, setDestination] = useState("");
  const [result, setResult] = useState(null);
  const [searchState, setSearchState] = useState("idle"); // idle | loading | found | not_found | error

  const passportOptions = toCountryOptions(countries, SUPPORTED_PASSPORTS);
  const destinationOptions = toCountryOptions(countries).filter((o) => o.value !== nationality);

  function handleNationalityChange(code) {
    setNationality(code);
    if (code === destination) setDestination("");
  }

  async function handleSearch(e) {
    e.preventDefault();
    if (!nationality || !destination) return;

    setSearchState("loading");
    try {
      // Single-path lookup: pulls just this one requirement record instead
      // of downloading the entire requirements tree client-side.
      const snap = await get(ref(rtdb, `requirements/${nationality}/${destination}`));
      if (snap.exists()) {
        setResult(snap.val());
        setSearchState("found");
      } else {
        setResult(null);
        setSearchState("not_found");
      }
    } catch (err) {
      console.error("Visa lookup failed:", err);
      setSearchState("error");
    }
  }

  return (
    <section aria-label="Tourist visa search">
      <p>Check the entry rules for a short visit with a US or Canadian passport.</p>

      <form onSubmit={handleSearch} className="visa-explorer-form">
        <Select
          label="Passport country"
          placeholder="Select your passport"
          value={nationality}
          onChange={handleNationalityChange}
          options={passportOptions}
        />

        <Select
          label="Destination country"
          placeholder="Select a country"
          value={destination}
          onChange={setDestination}
          options={destinationOptions}
        />

        <Button type="submit" label="Check requirements" disabled={!nationality || !destination} />
      </form>

      <div aria-live="polite" className="visa-explorer-result">
        {searchState === "loading" && <p className="loading-message">Checking...</p>}

        {searchState === "error" && (
          <p role="alert" className="error-message">
            Something went wrong looking that up. Please try again.
          </p>
        )}

        {searchState === "not_found" && (
          <p className="placeholder-note">
            We don't have entry rules for {countries[nationality]?.name} →{" "}
            {countries[destination]?.name} yet.
          </p>
        )}

        {searchState === "found" && result && (
          <div className="visa-result-card">
            <h2>
              {countries[nationality]?.name} → {countries[destination]?.name}
            </h2>
            <p className="visa-requirement-badge">
              {visaTypes[result.requirementType]?.label || result.requirementType}
            </p>
            {result.maxStayDays != null && (
              <p>
                <strong>Max stay:</strong>{" "}
                {result.maxStayRaw || `${result.maxStayDays} days`}
              </p>
            )}
            {result.notes && (
              <p>
                <strong>Notes:</strong> {result.notes}
              </p>
            )}
            <SourceCitation lastVerifiedAt={result.lastVerifiedAt} sourceUrl={result.sourceUrl} />
          </div>
        )}
      </div>
    </section>
  );
}
