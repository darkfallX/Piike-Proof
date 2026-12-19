import type { NextConfig } from "next";
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(self)" },
];
const config: NextConfig = {
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["viem", "drizzle-orm"],
  experimental: { cpus: 2 },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};
export default config;
