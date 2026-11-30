import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { serviceUnavailable } from "@/lib/api/responses";
import { authRejected, createAuthenticatedClient, createAuthClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const REFRESH_COOKIE = "stk-refresh-token";
const COOKIE_MAX_AGE = 400 * 24 * 60 * 60;

function persistRefreshToken(response: NextResponse, refreshToken: string) {
  response.cookies.set(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    secure: process.env.NODE_ENV === "production",
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export async function POST() {
  const cookieStore = await cookies();
  const refreshToken = cookieStore.get(REFRESH_COOKIE)?.value;
  const auth = createAuthClient();

  let result = refreshToken
    ? await auth.auth.refreshSession({ refresh_token: refreshToken })
    : await auth.auth.signInAnonymously();

  // A new anonymous user replaces the old one for good, and with it every Visit and Dietary
  // choice (ADR-0004). Start one only when Auth refused the token, never because Auth was down.
  if (refreshToken && (result.error ? authRejected(result.error) : !result.data.session || !result.data.user)) {
    result = await auth.auth.signInAnonymously();
  }

  const { session, user } = result.data;
  if (result.error && !authRejected(result.error)) {
    console.error("identity bootstrap failed", { status: result.error.status, message: result.error.message });
    return serviceUnavailable();
  }
  if (result.error || !session || !user) {
    return NextResponse.json(
      { error: { code: "internal-error", message: "Hindi maihanda ang identity ngayon." } },
      { status: 500 },
    );
  }

  const userClient = createAuthenticatedClient(session.access_token);
  const { error: profileError } = await userClient
    .from("profiles")
    .upsert({ id: user.id }, { onConflict: "id", ignoreDuplicates: true });
  if (profileError) {
    return persistRefreshToken(
      NextResponse.json(
        { error: { code: "internal-error", message: "Hindi maihanda ang Profile ngayon." } },
        { status: 500 },
      ),
      session.refresh_token,
    );
  }

  const { data: profile } = await userClient.from("profiles").select("display_name").eq("id", user.id).maybeSingle();

  return persistRefreshToken(
    NextResponse.json({
      displayName: profile?.display_name ?? null,
      accessToken: session.access_token,
      expiresAt: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
      personId: user.id,
    }),
    session.refresh_token,
  );
}
