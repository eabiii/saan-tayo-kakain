import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The e2e suite builds into its own directory so it never clobbers a running dev server.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // A stray package-lock.json above the repo makes Turbopack guess the wrong
  // workspace root. Pin it to this directory.
  turbopack: { root: __dirname },
};

export default nextConfig;
