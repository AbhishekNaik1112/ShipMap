import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/**": ["../../content/**/*"],
    "/studio": ["../../content/**/*"],
    "/studio/**/*": ["../../content/**/*"],
  },
};

export default nextConfig;
