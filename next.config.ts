import type { NextConfig } from "next";

// The Content-Security-Policy header is set per request (with a nonce) in src/proxy.ts.

const nextConfig: NextConfig = {
  // Every page here is per-user and rendered at request time, so Cache Components is not used.
  cacheComponents: false,
  poweredByHeader: false,
  experimental: {
    // Receipts are uploaded through a server action (10 MB file limit plus form overhead).
    serverActions: { bodySizeLimit: "11mb" },
  },
  turbopack: {
    // exceljs → unzipper optionally requires the AWS S3 client, which is never used here.
    resolveAlias: { "@aws-sdk/client-s3": "./src/lib/empty-module.js" },
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
        ],
      },
    ];
  },
};

export default nextConfig;
