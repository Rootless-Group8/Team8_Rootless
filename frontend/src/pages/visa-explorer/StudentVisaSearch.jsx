import { useState } from "react";
import { apiFetch } from "../../lib/apiClient";
import Select from "../../components/Select";
import TextInput from "../../components/TextInput";
import Button from "../../components/Button";
import SourceCitation from "../../components/SourceCitation";
import {
  SUPPORTED_PASSPORTS,
  STUDENT_DESTINATIONS,
  toCountryOptions,
  daysUntil,
  formatIsoDate,
} from "../../lib/visaScope";

// Student tab: the detailed student visa programs for the 10 seeded
// countries, from /api/eligibility (purpose=study). With an arrival date
// it also asks /api/deadlines for each program's latest apply-by date and
// shows how many days are left.
export default function StudentVisaSearch({ countries }) {
  const [nationality, setNationality] = useState("");
  const [destination, setDestination] = useState("");
  const [arrivalDate, setArrivalDate] = useState("");
  const [programs, setPrograms] = useState([]);
  const [deadlines, setDeadlines] = useState({}); // visa id -> deadline result or { error }
  const [searchState, setSearchState] = useState("idle"); // idle | loading | found | no_match | error
  const [errorMessage, setErrorMessage] = useState("");

  const passportOptions = toCountryOptions(countries, SUPPORTED_PASSPORTS);
  const destinationOptions = toCountryOptions(countries, STUDENT_DESTINATIONS).filter(
    (o) => o.value !== nationality,
  );

  const arrivalInPast = arrivalDate !== "" && daysUntil(arrivalDate) < 0;

  function handleNationalityChange(code) {
    setNationality(code);
    if (code === destination) setDestination("");
  }

  async function handleSearch(e) {
    e.preventDefault();
    if (!nationality || !destination || arrivalInPast) return;

    setSearchState("loading");
    setErrorMessage("");
    setDeadlines({});
    try {
      const params = new URLSearchParams({ passport: nationality, destination, purpose: "study" });
      const data = await apiFetch(`/api/eligibility?${params}`);

      if (data.status !== "ok" || !data.visas?.length) {
        setPrograms([]);
        setSearchState("no_match");
        return;
      }
      setPrograms(data.visas);
      setSearchState("found");

      if (arrivalDate) {
        const entries = await Promise.all(
          data.visas.map(async (visa) => {
            try {
              const result = await apiFetch("/api/deadlines", {
                method: "POST",
                json: { country: destination, visaType: visa.id, arrivalDate },
              });
              return [visa.id, result];
            } catch (err) {
              return [visa.id, { error: err.message }];
            }
          }),
        );
        setDeadlines(Object.fromEntries(entries));
      }
    } catch (err) {
      console.error("Student visa lookup failed:", err);
      setErrorMessage(err.message);
      setSearchState("error");
    }
  }

  return (
    <section aria-label="Student visa search">
      <p>
        See student visa programs for 10 countries with a US or Canadian passport. Add your
        arrival date to see the latest date to apply.
      </p>

      <form onSubmit={handleSearch} className="visa-explorer-form">
        <Select
          label="Passport country"
          placeholder="Select your passport"
          value={nationality}
          onChange={handleNationalityChange}
          options={passportOptions}
        />

        <Select
          label="Where you'll study"
          placeholder="Select a country"
          value={destination}
          onChange={setDestination}
          options={destinationOptions}
        />

        <TextInput
          label="Planned arrival date (optional)"
          type="date"
          value={arrivalDate}
          onChange={setArrivalDate}
          error={arrivalInPast ? "Arrival date can't be in the past." : ""}
        />

        <Button
          type="submit"
          label="Find student visas"
          disabled={!nationality || !destination || arrivalInPast}
        />
      </form>

      <div aria-live="polite" className="visa-explorer-result">
        {searchState === "loading" && <p className="loading-message">Checking...</p>}

        {searchState === "error" && (
          <p role="alert" className="error-message">
            {errorMessage || "Something went wrong looking that up. Please try again."}
          </p>
        )}

        {searchState === "no_match" && (
          <p className="placeholder-note">
            We don't have student visa programs for {countries[destination]?.name} yet.
          </p>
        )}

        {searchState === "found" && (
          <>
            <h2 className="student-visa-heading">
              {countries[nationality]?.name} → {countries[destination]?.name}
            </h2>
            {programs.map((visa) => (
              <StudentProgramCard key={visa.id} visa={visa} deadline={deadlines[visa.id]} />
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function formatProcessingTime(processingTime) {
  if (!processingTime || processingTime.maxDays == null) return null;
  const { minDays, maxDays } = processingTime;
  if (minDays == null || minDays === maxDays) return `About ${maxDays} days`;
  return `${minDays} to ${maxDays} days`;
}

function StudentProgramCard({ visa, deadline }) {
  const processing = formatProcessingTime(visa.processingTime);

  return (
    <article className="visa-result-card student-program-card">
      <h3>{visa.name}</h3>

      {deadline && <ApplyByNotice deadline={deadline} />}

      <dl className="student-program-facts">
        {processing && (
          <>
            <dt>Processing time</dt>
            <dd>{processing}</dd>
          </>
        )}
        {visa.fees && (
          <>
            <dt>Fees</dt>
            <dd>{visa.fees}</dd>
          </>
        )}
        {visa.validityDuration && (
          <>
            <dt>How long it lasts</dt>
            <dd>{visa.validityDuration}</dd>
          </>
        )}
      </dl>

      {visa.eligibilityCriteria?.length > 0 && (
        <details className="student-program-criteria">
          <summary>Eligibility requirements ({visa.eligibilityCriteria.length})</summary>
          <ul>
            {visa.eligibilityCriteria.map((criterion) => (
              <li key={criterion}>{criterion}</li>
            ))}
          </ul>
        </details>
      )}

      <SourceCitation lastVerifiedAt={visa.lastVerified} sourceUrl={visa.sourceUrl} />
    </article>
  );
}

function ApplyByNotice({ deadline }) {
  if (deadline.error) {
    return <p className="apply-by apply-by--unknown">{deadline.error}</p>;
  }

  const applyBy = deadline.deadlines?.[0]?.date;
  if (!applyBy) {
    return (
      <p className="apply-by apply-by--unknown">
        {deadline.warnings?.[0] ||
          "We couldn't calculate an apply-by date. Check the official source."}
      </p>
    );
  }

  const daysLeft = daysUntil(applyBy);
  const passed = daysLeft < 0;
  let countdown;
  if (passed) countdown = `passed ${-daysLeft} day${daysLeft === -1 ? "" : "s"} ago`;
  else if (daysLeft === 0) countdown = "today";
  else countdown = `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;

  return (
    <div className={`apply-by ${passed ? "apply-by--passed" : ""}`}>
      <p className="apply-by-date">
        <strong>Apply by {formatIsoDate(applyBy)}</strong>
        <span className="apply-by-countdown"> · {countdown}</span>
      </p>
      <p className="apply-by-note">
        {passed
          ? "This visa may not be processed before you arrive. Consider a later start date."
          : "Based on the longest processing time, counting back from your arrival date."}
      </p>
    </div>
  );
}
