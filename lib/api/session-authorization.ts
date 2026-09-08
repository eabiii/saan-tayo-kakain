import "server-only";

import type { RequestIdentity } from "@/lib/supabase/server";
import { requestIdentity } from "@/lib/supabase/server";
import { readSessionForCaller } from "./picks";
import { apiError } from "./responses";

type SessionForCaller = NonNullable<Awaited<ReturnType<typeof readSessionForCaller>>>;

type AuthorizedSession = {
  identity: RequestIdentity;
  session: SessionForCaller;
};

type AuthorizationFailure = {
  response: ReturnType<typeof apiError>;
};

export async function authorizeParticipant(
  request: Request,
  sessionId: string,
): Promise<AuthorizedSession | AuthorizationFailure> {
  const identity = await requestIdentity(request);
  if (!identity) {
    return { response: apiError("unauthorized", "Kailangan munang ihanda ang identity mo.") };
  }
  const session = await readSessionForCaller(identity.supabase, sessionId);
  if (!session) {
    return { response: apiError("not-found", "Hindi makita ang Session na ito.") };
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
