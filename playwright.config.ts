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

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  webServer: {
    command: "npx next dev --webpack -p 3100",
    url: "http://localhost:3100",
    reuseExistingServer: !process.env.CI,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: local.API_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: local.PUBLISHABLE_KEY ?? local.ANON_KEY,
      SUPABASE_SECRET_KEY: local.SECRET_KEY ?? local.SERVICE_ROLE_KEY,
      ENRICH_WITH_GOOGLE: "false",
      REALTIME_ENABLED: "true",
    },
    timeout: 120_000,
  },
  projects: [
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
  ],
});
