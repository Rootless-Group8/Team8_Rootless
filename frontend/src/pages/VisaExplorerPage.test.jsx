import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import VisaExplorerPage from "./VisaExplorerPage";
import { get } from "firebase/database";
import { apiFetch } from "../lib/apiClient";

vi.mock("../firebase/config", () => ({ rtdb: {}, auth: {} }));

vi.mock("firebase/database", () => ({
  ref: vi.fn((db, path) => path),
  get: vi.fn(),
}));

vi.mock("../lib/apiClient", () => ({ apiFetch: vi.fn() }));

// Includes every code in visaScope.js's STUDENT_DESTINATIONS (the 10
// seeded student-visa countries) so the student-destination tests get a
// real name instead of toCountryOptions()'s bare-code fallback, plus a
// couple of non-seeded countries (FR, IN) to exercise tourist-only paths.
const COUNTRIES = {
  US: { name: "United States" },
  CA: { name: "Canada" },
  JP: { name: "Japan" },
  GB: { name: "United Kingdom" },
  AU: { name: "Australia" },
  DE: { name: "Germany" },
  ES: { name: "Spain" },
  MX: { name: "Mexico" },
  NL: { name: "Netherlands" },
  NZ: { name: "New Zealand" },
  PT: { name: "Portugal" },
  FR: { name: "France" },
  IN: { name: "India" },
};

const VISA_TYPES = { visa_free: { label: "Visa Free" } };

const snapshot = (val) => ({ exists: () => val != null, val: () => val });

// YYYY-MM-DD for today + n days (local), matching what a date input gives.
function isoInDays(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function mockFirebase(requirements = {}) {
  get.mockImplementation(async (path) => {
    if (path === "countries") return snapshot(COUNTRIES);
    if (path === "visaTypes") return snapshot(VISA_TYPES);
    return snapshot(requirements[path] ?? null);
  });
}

function renderPage(url = "/visa-explorer") {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <VisaExplorerPage />
    </MemoryRouter>,
  );
}

const optionLabels = (select) =>
  within(select)
    .getAllByRole("option")
    .filter((o) => !o.disabled)
    .map((o) => o.textContent);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("VisaExplorerPage", () => {
  it("opens on the Tourist tab with only US and Canadian passports", async () => {
    mockFirebase();
    renderPage();

    const tourist = await screen.findByRole("tab", { name: "Tourist visa" });
    expect(tourist).toHaveAttribute("aria-selected", "true");
    expect(optionLabels(screen.getByLabelText("Passport country"))).toEqual([
      "Canada",
      "United States",
    ]);
  });

  it("shows the tourist entry rule for a passport and destination", async () => {
    mockFirebase({
      "requirements/US/JP": {
        requirementType: "visa_free",
        maxStayDays: 90,
        maxStayRaw: "90 days",
        notes: "eVisa also available.",
      },
    });
    renderPage();
    const user = userEvent.setup();

    await user.selectOptions(await screen.findByLabelText("Passport country"), "US");
    const destination = screen.getByLabelText("Destination country");
    expect(optionLabels(destination)).not.toContain("United States");
    await user.selectOptions(destination, "JP");
    await user.click(screen.getByRole("button", { name: "Check requirements" }));

    expect(await screen.findByText("Visa Free")).toBeInTheDocument();
    expect(screen.getByText("90 days")).toBeInTheDocument();
  });

  it("opens straight to the Student tab from ?type=student", async () => {
    mockFirebase();
    renderPage("/visa-explorer?type=student");

    const student = await screen.findByRole("tab", { name: "Student visa" });
    expect(student).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Where you'll study")).toBeInTheDocument();
  });

  it("lists only seeded student countries and shows the apply-by date with days left", async () => {
    mockFirebase();
    const arrival = isoInDays(120);
    const applyBy = isoInDays(23);
    apiFetch.mockImplementation(async (path) => {
      if (path.startsWith("/api/eligibility")) {
        return {
          status: "ok",
          visas: [
            {
              id: "student_visa",
              name: "Student Visa (Status of Residence: Student)",
              processingTime: { minDays: 37, maxDays: 97 },
              fees: "About 15,000 yen",
              eligibilityCriteria: ["Certificate of Eligibility from your school"],
              sourceUrl: "https://example.org/jp-student",
            },
          ],
        };
      }
      return { status: "ok", deadlines: [{ name: "Latest date to apply", date: applyBy }], warnings: [] };
    });

    renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("tab", { name: "Student visa" }));

    await user.selectOptions(screen.getByLabelText("Passport country"), "US");
    const destination = screen.getByLabelText("Where you'll study");
    // All 10 of STUDENT_DESTINATIONS (visaScope.js), sorted by name, minus
    // the chosen nationality (US, which isn't one of the 10 anyway).
    expect(optionLabels(destination)).toEqual([
      "Australia",
      "Canada",
      "Germany",
      "Japan",
      "Mexico",
      "Netherlands",
      "New Zealand",
      "Portugal",
      "Spain",
      "United Kingdom",
    ]);

    await user.selectOptions(destination, "JP");
    await user.type(screen.getByLabelText("Planned arrival date (optional)"), arrival);
    await user.click(screen.getByRole("button", { name: "Find student visas" }));

    expect(
      await screen.findByRole("heading", { name: "Student Visa (Status of Residence: Student)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("37 to 97 days")).toBeInTheDocument();
    expect(await screen.findByText(/23 days left/)).toBeInTheDocument();

    expect(apiFetch).toHaveBeenCalledWith("/api/eligibility?passport=US&destination=JP&purpose=study");
    expect(apiFetch).toHaveBeenCalledWith("/api/deadlines", {
      method: "POST",
      json: { country: "JP", visaType: "student_visa", arrivalDate: arrival },
    });
  });

  it("skips the deadline lookup when no arrival date is given", async () => {
    mockFirebase();
    apiFetch.mockResolvedValue({
      status: "ok",
      visas: [{ id: "student_visa", name: "Student Visa", processingTime: { minDays: 7, maxDays: 7 } }],
    });

    renderPage("/visa-explorer?type=student");
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Passport country"), "CA");
    await user.selectOptions(screen.getByLabelText("Where you'll study"), "JP");
    await user.click(screen.getByRole("button", { name: "Find student visas" }));

    expect(await screen.findByText("About 7 days")).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it("blocks a past arrival date", async () => {
    mockFirebase();
    renderPage("/visa-explorer?type=student");
    const user = userEvent.setup();

    await user.selectOptions(await screen.findByLabelText("Passport country"), "US");
    await user.selectOptions(screen.getByLabelText("Where you'll study"), "JP");
    await user.type(screen.getByLabelText("Planned arrival date (optional)"), isoInDays(-3));

    expect(screen.getByText("Arrival date can't be in the past.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find student visas" })).toBeDisabled();
  });
});
