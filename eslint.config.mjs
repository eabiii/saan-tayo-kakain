import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * The `lib/domain` purity boundary (PLAN.md §3, ADR-0002).
 *
 * The selection algorithm is the module most likely to move to a dedicated
 * service later. It stays portable only if nothing framework-shaped leaks in,
 * and a convention does not survive contact with a deadline — so it is a lint
 * error. Do not add an exception; move the offending code out of `lib/domain`
 * instead.
 */
const domainPurity = {
  files: ["lib/domain/**/*.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: [
              "next",
              "next/*",
              "react",
              "react-dom",
              "react/*",
              "server-only",
              "client-only",
              "@supabase/*",
              "@/app/*",
              "@/components/*",
              "@/lib/supabase/*",
              "@/lib/places/*",
            ],
            message:
              "lib/domain must stay framework-free (PLAN.md §3, ADR-0002). Move this code out of lib/domain rather than adding an exception.",
          },
        ],
      },
    ],
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  domainPurity,
  globalIgnores([".next/**", ".next-e2e/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
