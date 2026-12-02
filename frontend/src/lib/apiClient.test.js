import { vi } from "vitest";
import { apiFetch, ApiError } from "./apiClient";

vi.mock("../firebase/config", () => ({
  auth: { currentUser: { getIdToken: vi.fn().mockResolvedValue("test-token") } },
}));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  vi.stubEnv("VITE_API_BASE_URL", "https://api.example.com");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("apiFetch", () => {
  it("attaches the Firebase ID token as a Bearer header", async () => {
    fetch.mockResolvedValueOnce(jsonResponse(200, { documents: [] }));

    await apiFetch("/api/documents");

    const [, init] = fetch.mock.calls[0];
    expect(init.headers.get("Authorization")).toBe("Bearer test-token");
  });

  it("returns the parsed JSON body on a 2xx response", async () => {
    fetch.mockResolvedValueOnce(jsonResponse(200, { documents: [{ id: "doc1" }] }));

    const data = await apiFetch("/api/documents");

    expect(data).toEqual({ documents: [{ id: "doc1" }] });
  });

  it("throws an ApiError (not a plain Error) on a non-2xx response", async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse(401, { message: "Token expired.", error: "AUTH_EXPIRED" }),
    );

    // instanceof Error AND instanceof ApiError — a real subclass, not a
    // plain Error with extra properties tacked on.
    await expect(apiFetch("/api/documents")).rejects.toBeInstanceOf(ApiError);
    await expect(apiFetch("/api/documents")).rejects.toBeInstanceOf(Error);
  });

  it("carries status/code/details on the thrown ApiError", async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse(401, { message: "Token expired.", error: "AUTH_EXPIRED" }),
    );

    await expect(apiFetch("/api/documents")).rejects.toMatchObject({
      message: "Token expired.",
      status: 401,
      code: "AUTH_EXPIRED",
    });
  });

  it("falls back to a generic message when the error response has no body", async () => {
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("not valid JSON");
      },
    });

    await expect(apiFetch("/api/documents")).rejects.toMatchObject({
      message: "Request failed with status 500.",
      status: 500,
    });
  });
});
