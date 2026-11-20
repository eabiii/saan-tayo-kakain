"use client";

import { useEffect } from "react";

/**
 * Makes a view current whenever the person comes back to it (window focus or the
 * tab becoming visible). Without Realtime this is how it stays fresh; with it, it is the fallback.
 */
export function useRefetchOnReturn({ enabled, refetch, immediately = false }: {
  enabled: boolean;
  refetch: () => Promise<unknown>;
  /** Also refetch once as soon as the hook is enabled. */
  immediately?: boolean;
}) {
  useEffect(() => {
    if (!enabled) return;
    const run = () => { void refetch().catch(() => undefined); };
    const onVisibility = () => { if (document.visibilityState === "visible") run(); };
    if (immediately) run();
    window.addEventListener("focus", run);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", run);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, immediately, refetch]);
}
