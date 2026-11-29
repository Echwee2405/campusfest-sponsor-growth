import path from "node:path";
import nextEnv from "@next/env";

// Also read submission-b/.env.local (one level up), so the key can live next to the README.
// forceReload: Next caches its own first load (app dir), which would skip this call
nextEnv.loadEnvConfig(path.join(process.cwd(), ".."), process.env.NODE_ENV !== "production", { info: () => {}, error: console.error }, true);

/** @type {import('next').NextConfig} */
export default {
  serverExternalPackages: ["@electric-sql/pglite"],
  outputFileTracingIncludes: { "/**": ["./seed/**"] },
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
  poweredByHeader: false,
};
