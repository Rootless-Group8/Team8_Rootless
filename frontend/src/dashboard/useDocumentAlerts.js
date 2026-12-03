import { useEffect, useState } from "react";
import { apiFetch, ApiError } from "../lib/apiClient";

export function useDocumentAlerts(uid) {
  const [state, setState] = useState({ loading: true, documents: [], error: null });

  useEffect(() => {
    if (!uid) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- single state transition tied to the `uid` dependency changing, not a cascading-render pattern.
      setState({ loading: false, documents: [], error: null });
      return;
    }

    let cancelled = false;

    async function loadDocuments() {
      try {
        const data = await apiFetch("/api/documents");
        if (!cancelled) {
          setState({ loading: false, documents: data?.documents || [], error: null });
        }
      } catch (err) {
        console.error("Failed to load documents:", err);
        // Runtime type check (subtype polymorphism): an expired/invalid
        // session (ApiError with status 401) gets a message that tells the
        // user what to actually do about it; any other error — including a
        // plain Error from something unrelated to the API call — falls
        // back to the generic message, same shape as the backend's
        // handleError() picking behavior by the error's runtime type.
        const message =
          err instanceof ApiError && err.status === 401
            ? "Your session expired. Log in again to see your documents."
            : "Couldn't load your documents.";
        if (!cancelled) {
          setState({ loading: false, documents: [], error: message });
        }
      }
    }

    loadDocuments();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  return state;
}