import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["node:sqlite"],
  outputFileTracingRoot: path.join(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/**": ["../../content/**/*"],
    "/studio": ["../../content/**/*"],
    "/studio/**/*": ["../../content/**/*"],
  },
  webpack: (config, { isServer, webpack }) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false,
    };

    if (!isServer) {
      config.plugins = config.plugins ?? [];
      config.plugins.push(
        new webpack.IgnorePlugin({
          resourceRegExp: /^node:/,
        })
      );

      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        "fs/promises": false,
        path: false,
        module: false,
        crypto: false,
        stream: false,
        "stream/promises": false,
        zlib: false,
        util: false,
        os: false,
        url: false,
        perf_hooks: false,
        worker_threads: false,
      };
    }

    return config;
  },
};

export default nextConfig;
