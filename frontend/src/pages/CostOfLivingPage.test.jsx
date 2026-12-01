import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import CostOfLivingPage from "./CostOfLivingPage";
import { apiFetch } from "../lib/apiClient";

vi.mock("../lib/apiClient", () => ({
  apiFetch: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const LOCATIONS = {
  locations: [
    { name: "Canada", slug: "canada", currency: "CAD" },
    { name: "Japan", slug: "japan", currency: "JPY" },
  ],
};

function notFoundError() {
  const err = new Error("No cost of living data");
  err.status = 404;
  return err;
}

function mockApi(lookup) {
  // First call (component mount) loads the destination list; second call
  // (destination select) loads that destination's estimates.
  apiFetch.mockResolvedValueOnce(LOCATIONS);
  if (lookup instanceof Error) {
    apiFetch.mockRejectedValueOnce(lookup);
  } else {
    apiFetch.mockResolvedValueOnce(lookup);
  }
}

describe("CostOfLivingPage", () => {
  it("lists only the destinations returned by the API", async () => {
    apiFetch.mockResolvedValueOnce(LOCATIONS);

    render(<CostOfLivingPage />);

    const select = await screen.findByLabelText("Destination country");
    const labels = Array.from(select.options).map((o) => o.textContent);
    expect(labels).toEqual(["Select a country", "Canada", "Japan"]);
    expect(apiFetch).toHaveBeenCalledWith("/api/cost-of-living");
  });

  it("renders an amount for each category, the total, and the last-updated date", async () => {
    mockApi({
      location: "Japan",
      slug: "japan",
      currency: "JPY",
      lastUpdated: "2026-10-27",
      monthlyEstimates: {
        housing: 90000,
        groceries: 45000,
        transport: 12000,
        utilities: 17000,
        diningOut: 30000,
      },
    });

    render(<CostOfLivingPage />);
    const user = userEvent.setup();

    const select = await screen.findByLabelText("Destination country");
    await user.selectOptions(select, "Japan");

    expect(await screen.findByText("JPY 90000 / month")).toBeInTheDocument();
    expect(screen.getByText("JPY 45000 / month")).toBeInTheDocument();
    expect(screen.getByText("JPY 12000 / month")).toBeInTheDocument();
    expect(screen.getByText("JPY 17000 / month")).toBeInTheDocument();
    expect(screen.getByText("JPY 30000 / month")).toBeInTheDocument();
    expect(screen.getByText("JPY 194000 / month")).toBeInTheDocument();
    expect(screen.getByText(/Last updated Oct 27, 2026/)).toBeInTheDocument();
    expect(apiFetch).toHaveBeenLastCalledWith("/api/cost-of-living/japan");
  });

  it("skips a category with no numeric amount instead of rendering it", async () => {
    mockApi({
      location: "Canada",
      slug: "canada",
      currency: "CAD",
      lastUpdated: "2026-10-27",
      monthlyEstimates: {
        housing: 2100,
        groceries: 450,
        transport: 130,
        utilities: 180,
        diningOut: undefined,
      },
    });

    render(<CostOfLivingPage />);
    const user = userEvent.setup();

    const select = await screen.findByLabelText("Destination country");
    await user.selectOptions(select, "Canada");

    expect(await screen.findByText("CAD 2100 / month")).toBeInTheDocument();
    expect(screen.queryByText("Dining out")).not.toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it("shows the not-found state when the API has no data for a destination", async () => {
    mockApi(notFoundError());

    render(<CostOfLivingPage />);
    const user = userEvent.setup();

    const select = await screen.findByLabelText("Destination country");
    await user.selectOptions(select, "Japan");

    expect(
      await screen.findByText(/Cost-of-living data isn't available yet for Japan/),
    ).toBeInTheDocument();
  });

  it("shows an error when the destination list can't load", async () => {
    apiFetch.mockRejectedValueOnce(new Error("network down"));

    render(<CostOfLivingPage />);

    expect(
      await screen.findByText(/Couldn't load the list of destinations/),
    ).toBeInTheDocument();
  });
});
