import { useEffect, useState } from "react";
import { ref, get } from "firebase/database";
import { rtdb } from "../firebase/config";
import { apiFetch } from "../lib/apiClient";
import "./RelocationGuidesPage.css";
import SourceCitation from "../components/SourceCitation";
import Select from "../components/Select";

// Order controls both tab order and which section shows by default.
// Adding a second country only ever requires new data at
// relocationGuides/{iso2} in RTDB — this array, and everything below it,
// stays the same regardless of how many countries exist.
const SECTIONS = [
  { key: "housing", label: "Housing" },
  { key: "healthcare", label: "Healthcare" },
  { key: "banking", label: "Banking" },
  { key: "transport", label: "Transport" },
];

export default function RelocationGuidesPage() {
  const [countries, setCountries] = useState({});
  const [guides, setGuides] = useState({});
  const [loadingReference, setLoadingReference] = useState(true);
  const [destination, setDestination] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [activeSection, setActiveSection] = useState(SECTIONS[0].key);

  // Guides come from the backend (GET /api/relocation-guides) because the
  // database rules don't let the browser read relocationGuides/ directly.
  // They're small, so load them all once and only list countries that
  // actually have one, instead of offering all 193.
  useEffect(() => {
    async function loadReferenceData() {
      try {
        const [countriesSnap, guidesData] = await Promise.all([
          get(ref(rtdb, "countries")),
          apiFetch("/api/relocation-guides"),
        ]);
        setCountries(countriesSnap.val() || {});
        setGuides(guidesData.guides || {});
      } catch (err) {
        console.error("Failed to load relocation guides:", err);
        setLoadError(true);
      } finally {
        setLoadingReference(false);
      }
    }
    loadReferenceData();
  }, []);

  const countryOptions = Object.keys(guides)
    .map((code) => ({ code, name: countries[code]?.name || code }))
    .sort((a, b) => a.name.localeCompare(b.name));

  function handleDestinationChange(code) {
    setDestination(code);
    setActiveSection(SECTIONS[0].key);
  }

  if (loadingReference) {
    return <p className="loading-message">Loading country data...</p>;
  }

  const guide = destination ? guides[destination] : null;
  const activeSectionData = guide ? guide[activeSection] : null;

  return (
    <div className="relocation-guides-page">
      <h1>Relocation Guides</h1>
      <p>See what to expect for housing, healthcare, banking, and transport before you move.</p>
      {countryOptions.length > 0 && (
        <p className="placeholder-note">
          Guides are available for {countryOptions.map((c) => c.name).join(", ")}.
        </p>
      )}

      <div className="relocation-guides-select">
        <Select
          label="Destination country"
          placeholder="Select a country"
          value={destination}
          onChange={handleDestinationChange}
          options={countryOptions.map((c) => ({ value: c.code, label: c.name }))}
        />
      </div>

      {loadError && (
        <p className="error-message" role="alert">
          Couldn't load relocation guides. Try refreshing the page.
        </p>
      )}

      {guide && (
        <div className="relocation-guides-content">
          {/* Plain state-driven tabs, not routing — switching sections
              never reloads the page or changes the URL. */}
          <div className="relocation-guides-tabs" role="tablist">
            {SECTIONS.map((section) => (
              <button
                key={section.key}
                type="button"
                role="tab"
                aria-selected={activeSection === section.key}
                className={`relocation-guides-tab${
                  activeSection === section.key ? " relocation-guides-tab--active" : ""
                }`}
                onClick={() => setActiveSection(section.key)}
              >
                {section.label}
              </button>
            ))}
          </div>

          {activeSectionData && (
            <div className="relocation-guides-panel" role="tabpanel">
              <p className="relocation-guides-summary">{activeSectionData.summary}</p>
              <ul className="relocation-guides-tips">
                {activeSectionData.tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
              <SourceCitation
                lastVerifiedAt={activeSectionData.lastVerifiedAt}
                sourceUrl={activeSectionData.sourceUrl}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
