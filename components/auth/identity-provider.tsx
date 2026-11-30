"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

interface IdentitySession {
  accessToken: string;
  expiresAt: number;
  personId: string;
  displayName?: string | null;
}

interface IdentityContextValue {
  session: IdentitySession | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<IdentitySession>;
  authenticatedFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const IdentityContext = createContext<IdentityContextValue | null>(null);

let pendingRefresh: Promise<IdentitySession> | null = null;

async function requestSession() {
  const response = await fetch("/api/auth/session", { method: "POST" });
  if (!response.ok) throw new Error("Hindi maihanda ang app ngayon.");
  return response.json() as Promise<IdentitySession>;
}

export function IdentityProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<IdentitySession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef(session);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const refresh = useCallback(async () => {
    pendingRefresh ??= requestSession().finally(() => { pendingRefresh = null; });
    const next = await pendingRefresh;
    setSession(next);
    setError(null);
    return next;
  }, []);

  useEffect(() => {
    pendingRefresh ??= requestSession().finally(() => { pendingRefresh = null; });
    void pendingRefresh.then((next) => {
      setSession(next);
      setError(null);
    }).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Hindi maihanda ang app ngayon.");
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!session) return;
    const refreshInMs = Math.max(1_000, session.expiresAt * 1000 - Date.now() - 60_000);
    const timer = window.setTimeout(() => void refresh(), refreshInMs);
    return () => window.clearTimeout(timer);
  }, [refresh, session]);

  const authenticatedFetch = useCallback(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    let active = sessionRef.current;
    if (!active || active.expiresAt * 1000 - Date.now() < 30_000) active = await refresh();
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${active.accessToken}`);
    return fetch(input, { ...init, headers });
  }, [refresh]);

  const value = useMemo(() => ({ session, loading, error, refresh, authenticatedFetch }), [session, loading, error, refresh, authenticatedFetch]);
  return <IdentityContext.Provider value={value}>{children}</IdentityContext.Provider>;
}

export function useIdentity() {
  const context = useContext(IdentityContext);
  if (!context) throw new Error("useIdentity must be used inside IdentityProvider");
  return context;
}
