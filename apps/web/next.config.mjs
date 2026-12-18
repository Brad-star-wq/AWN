import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The repo root, two levels up from apps/web. The engine TypeScript source lives
// there (../../src, imported via the @engine/* alias), so the bundler and the
// output file tracer must both be told the project extends that far.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Keep the Postgres driver as a runtime dependency, not bundled — it uses
  // node net/tls. It only ever runs server-side.
  serverExternalPackages: ['postgres'],
  turbopack: { root: repoRoot },
  outputFileTracingRoot: repoRoot,
  experimental: {
    // Allow importing the engine TypeScript source from outside apps/web.
    externalDir: true,
  },
};

export default nextConfig;
