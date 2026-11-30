export type ClaimAttempt = "claimed" | "collision" | "taken" | "error";

export type ClaimResult =
  | { kind: "claimed"; code: string }
  | { kind: "taken" }
  | { kind: "exhausted" }
  | { kind: "error" };

// Retries only on a Join Code collision; any other outcome ends the loop.
export async function claimJoinCode(
  generate: () => string,
  attempt: (code: string) => Promise<ClaimAttempt>,
  maxAttempts: number,
): Promise<ClaimResult> {
  for (let tries = 0; tries < maxAttempts; tries++) {
    const code = generate();
    const outcome = await attempt(code);
    if (outcome === "claimed") return { kind: "claimed", code };
    if (outcome === "taken") return { kind: "taken" };
    if (outcome === "error") return { kind: "error" };
  }
  return { kind: "exhausted" };
}
