export interface ReadinessCheck {
  name: string;
  probe: () => Promise<boolean>;
}

interface Options {
  timeoutMs: number;
  intervalMs: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/** Polls every check until all answer, or throws naming the ones that never did. A throwing probe counts as not ready. */
export async function waitForReady(checks: ReadinessCheck[], options: Options): Promise<void> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const deadline = now() + options.timeoutMs;
  let pending = checks;
  for (;;) {
    const results = await Promise.all(pending.map(async (check) => {
      try { return await check.probe(); } catch { return false; }
    }));
    pending = pending.filter((_, index) => !results[index]);
    if (pending.length === 0) return;
    if (now() >= deadline) {
      throw new Error(`Not ready after ${options.timeoutMs}ms: ${pending.map((check) => check.name).join(", ")}`);
    }
    await sleep(options.intervalMs);
  }
}
