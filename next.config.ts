import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A stray package-lock.json above the repo makes Turbopack guess the wrong
  // workspace root. Pin it to this directory.
  turbopack: { root: __dirname },
};

export default nextConfig;
