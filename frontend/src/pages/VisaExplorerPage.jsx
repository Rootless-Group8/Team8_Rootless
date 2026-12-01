import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ref, get } from "firebase/database";
import { rtdb } from "../firebase/config";
import TouristVisaSearch from "./visa-explorer/TouristVisaSearch";
import StudentVisaSearch from "./visa-explorer/StudentVisaSearch";
import "./VisaExplorerPage.css";

const TABS = [
  { id: "tourist", label: "Tourist visa" },
  { id: "student", label: "Student visa" },
];

// Visa Explorer with a Tourist | Student toggle. The selected tab lives in
// the URL (?type=student) so links can open straight to it.
export default function VisaExplorerPage() {
  const [countries, setCountries] = useState({});
  const [visaTypes, setVisaTypes] = useState({});
  const [loadingReference, setLoadingReference] = useState(true);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabRefs = useRef({});

  const activeTab = searchParams.get("type") === "student" ? "student" : "tourist";

  useEffect(() => {
    async function loadReferenceData() {
      try {
        const [countriesSnap, visaTypesSnap] = await Promise.all([
          get(ref(rtdb, "countries")),
          get(ref(rtdb, "visaTypes")),
        ]);
        setCountries(countriesSnap.val() || {});
        setVisaTypes(visaTypesSnap.val() || {});
      } catch (err) {
        console.error("Failed to load reference data:", err);
      } finally {
        setLoadingReference(false);
      }
    }
    loadReferenceData();
  }, []);

  function selectTab(id) {
    setSearchParams(id === "tourist" ? {} : { type: id }, { replace: true });
  }

  // Arrow keys move between tabs, per the WAI-ARIA tabs pattern.
  function handleTabKeyDown(e) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const index = TABS.findIndex((t) => t.id === activeTab);
    const step = e.key === "ArrowRight" ? 1 : -1;
    const next = TABS[(index + step + TABS.length) % TABS.length].id;
    selectTab(next);
    tabRefs.current[next]?.focus();
  }

  if (loadingReference) {
    return <p className="loading-message">Loading country data...</p>;
  }

  return (
    <div className="visa-explorer-page">
      <h1>Visa Explorer</h1>

      <div className="visa-explorer-tabs" role="tablist" aria-label="Visa type">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            ref={(el) => (tabRefs.current[tab.id] = el)}
            type="button"
            role="tab"
            id={`visa-tab-${tab.id}`}
            aria-selected={activeTab === tab.id}
            aria-controls={`visa-panel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            className={`visa-explorer-tab${activeTab === tab.id ? " is-active" : ""}`}
            onClick={() => selectTab(tab.id)}
            onKeyDown={handleTabKeyDown}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`visa-panel-${activeTab}`}
        aria-labelledby={`visa-tab-${activeTab}`}
      >
        {activeTab === "tourist" ? (
          <TouristVisaSearch countries={countries} visaTypes={visaTypes} />
        ) : (
          <StudentVisaSearch countries={countries} />
        )}
      </div>
    </div>
  );
}
