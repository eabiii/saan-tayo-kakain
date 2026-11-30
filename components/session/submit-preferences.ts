import type { Cuisine, Mood } from "@/lib/domain/types";

const SAVE_FAILED = "Hindi ma-save ang sagot mo ngayon.";

type AuthenticatedFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** Save a Participant's Mood, Cuisines and Avoids; says why in Taglish when it could not. */
export async function submitPreferences(
  authenticatedFetch: AuthenticatedFetch,
  sessionId: string,
  preferences: { mood: Mood; cuisines: Cuisine[]; avoid: Cuisine[] },
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const response = await authenticatedFetch(`/api/sessions/${sessionId}/submit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(preferences),
    });
    if (response.ok) return { ok: true };
    const body = await response.json();
    return { ok: false, message: body.error?.message ?? SAVE_FAILED };
  } catch {
    return { ok: false, message: SAVE_FAILED };
  }
}
