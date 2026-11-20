import { execFileSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

// The live-lobby specs talk to the real local Supabase (auth, API routes and Realtime).
// Every other spec stubs the network, so the environment is harmless to them.
function readLocalSupabaseEnvironment() {
  try {
    const output = execFileSync("node_modules/.bin/supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return Object.fromEntries(output.split("\n").flatMap((line) => {
      const match = line.match(/^([A-Z_]+)="?(.*?)"?$/);
      return match ? [[match[1], match[2]]] : [];
    }));
  } catch {
    throw new Error("Local Supabase is not running. Start it with `npx supabase start` before the e2e suite.");
  }
}

const local = readLocalSupabaseEnvironment();
// Test workers inherit this, so a spec can reach the same Supabase as the app.
process.env.NEXT_PUBLIC_SUPABASE_URL = local.API_URL;
process.env.SUPABASE_SECRET_KEY = local.SECRET_KEY ?? local.SERVICE_ROLE_KEY;

const supabaseEnvironment = {
  NEXT_PUBLIC_SUPABASE_URL: local.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.PUBLISHABLE_KEY ?? local.ANON_KEY,
  SUPABASE_SECRET_KEY: local.SECRET_KEY ?? local.SERVICE_ROLE_KEY,
  ENRICH_WITH_GOOGLE: "false",
};
// A built server, not `next dev`: no on-demand compile latency under parallel workers.
// The build goes to its own directory so it never clobbers a running dev server's `.next`.
const builtServerEnvironment = { ...supabaseEnvironment, NEXT_DIST_DIR: ".next-e2e" };
const KILL_SWITCH_SPEC = "**/realtime-kill-switch.spec.ts";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  // Servers start in order: the first builds, the second reuses that build with the kill switch off.
  // Neither is reused if already running, so a stale server can never answer for the suite.
  webServer: [
    {
      command: "npx next build --webpack && npx next start -p 3100",
      url: "http://localhost:3100",
      reuseExistingServer: false,
      env: { ...builtServerEnvironment, REALTIME_ENABLED: "true" },
      timeout: 300_000,
    },
    {
      command: "npx next start -p 3102",
      url: "http://localhost:3102",
      reuseExistingServer: false,
      env: { ...builtServerEnvironment, REALTIME_ENABLED: "false" },
      timeout: 120_000,
    },
  ],
  projects: [
    { name: "mobile-chromium", testIgnore: KILL_SWITCH_SPEC, use: { ...devices["Pixel 7"] } },
    { name: "desktop-chromium", testIgnore: KILL_SWITCH_SPEC, use: { ...devices["Desktop Chrome"] } },
    // The same app with REALTIME_ENABLED=false, on its own port.
    { name: "kill-switch", testMatch: KILL_SWITCH_SPEC, use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3102" } },
  ],
});
