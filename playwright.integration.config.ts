import { execFileSync } from "node:child_process";
import { defineConfig } from "@playwright/test";

function readLocalSupabaseEnvironment() {
  let output: string;
  try {
    output = execFileSync("node_modules/.bin/supabase", ["status", "-o", "env"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error("Local Supabase is not running. Start it with `npx supabase start` before the integration suite.");
  }

  return Object.fromEntries(output.split("\n").flatMap((line) => {
    const match = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    return match ? [[match[1], match[2]]] : [];
  }));
}

const local = readLocalSupabaseEnvironment();
process.env.NEXT_PUBLIC_SUPABASE_URL = local.API_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = local.PUBLISHABLE_KEY ?? local.ANON_KEY;
process.env.SUPABASE_SECRET_KEY = local.SECRET_KEY ?? local.SERVICE_ROLE_KEY;
process.env.ENRICH_WITH_GOOGLE = "false";

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || !process.env.SUPABASE_SECRET_KEY) {
  throw new Error("The local Supabase status did not return the API, publishable, and secret keys.");
}

const FAULT_PROXY_PORT = 3102;
const FAULT_PROXY_URL = `http://127.0.0.1:${FAULT_PROXY_PORT}`;

export default defineConfig({
  testDir: "./integration",
  globalSetup: "./integration/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  use: { baseURL: "http://localhost:3101", trace: "retain-on-failure" },
  webServer: [
    {
      // Passes Supabase through untouched until a test arms a fault on it.
      command: "node integration/fault-proxy-server.mjs",
      url: `${FAULT_PROXY_URL}/__fault`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { FAULT_PROXY_TARGET: local.API_URL, FAULT_PROXY_PORT: String(FAULT_PROXY_PORT) },
    },
    {
      command: "npx next dev --webpack -p 3101",
      url: "http://localhost:3101",
      reuseExistingServer: false,
      timeout: 120_000,
      // Only the Next server reaches Supabase through the proxy; tests talk to Supabase directly.
      env: { SUPABASE_PROXY_URL: FAULT_PROXY_URL },
    },
  ],
});
