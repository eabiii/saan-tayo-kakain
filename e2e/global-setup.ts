// `next dev` compiles each route on first request. Compiling several routes at
// once while parallel tests run starves the first test's 5s assertions, so
// compile the routes the suite visits before any test starts.
const ROUTES = ["/kain", "/sessions/warm-up/reveal", "/sessions/warm-up/lobby", "/api/sessions/warm-up/share", "/join/WARMUP", "/api/join/WARMUP", "/api/join/WARMUP/late", "/api/sessions/warm-up/submit", "/api/sessions/warm-up/pick", "/api/sessions/warm-up/reroll", "/api/sessions/solo", "/api/auth/session"];

export default async function globalSetup() {
  const base = "http://localhost:3100";
  for (const route of ROUTES) await fetch(`${base}${route}`).catch(() => undefined);
}
