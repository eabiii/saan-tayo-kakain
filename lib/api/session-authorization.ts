import "server-only";

import type { RequestIdentity } from "@/lib/supabase/server";
import { requestIdentity } from "@/lib/supabase/server";
import { readSessionForCaller, type SessionForCaller } from "./picks";
import { apiError, databaseFailure, serviceUnavailable, unauthorized } from "./responses";
import { SESSION_EXPIRED_MESSAGE } from "@/lib/domain/session";
import { hasExpired } from "./session-expiry";

type AuthorizedSession = {
  identity: RequestIdentity;
  session: SessionForCaller;
};

type AuthorizationFailure = {
  response: ReturnType<typeof apiError>;
};

/** The caller's identity, or the answer to give when there is none: 401 if Auth refused the token, 503 if Auth was unreachable. */
export async function authenticate(request: Request): Promise<{ identity: RequestIdentity } | AuthorizationFailure> {
  const identity = await requestIdentity(request);
  if (identity === "unauthenticated") return { response: unauthorized() };
  if (identity === "unavailable") return { response: serviceUnavailable() };
  return { identity };
}

/**
 * `allowExpired` is for reads only: an expired Session's lobby and Pick stay readable so the
 * client can show the dead end. Every route that changes a Session leaves it off.
 */
export async function authorizeParticipant(
  request: Request,
  sessionId: string,
  options: { allowExpired?: boolean } = {},
): Promise<AuthorizedSession | AuthorizationFailure> {
  const authenticated = await authenticate(request);
  if ("response" in authenticated) return authenticated;
  const { identity } = authenticated;
  const { session, error } = await readSessionForCaller(identity.supabase, sessionId);
  if (error) {
    return { response: databaseFailure("session read", error, "Hindi mabasa ang Session ngayon.") };
  }
  if (!session) {
    return { response: apiError("not-found", "Hindi makita ang Session na ito.") };
  }
  if (!options.allowExpired && hasExpired(session)) {
    return { response: apiError("session-expired", SESSION_EXPIRED_MESSAGE) };
  }
  return { identity, session };
}

export async function authorizeHost(
  request: Request,
  sessionId: string,
  forbiddenMessage: string,
): Promise<AuthorizedSession | AuthorizationFailure> {
  const authorized = await authorizeParticipant(request, sessionId);
  if ("response" in authorized) return authorized;
  if (authorized.session.host_id !== authorized.identity.personId) {
    return { response: apiError("forbidden", forbiddenMessage) };
  }
  return authorized;
}
