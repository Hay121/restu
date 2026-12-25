import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers.ts";

// Diisi Vercel saat build. Di komputer sendiri ketiganya kosong.
const { VERCEL_GIT_COMMIT_SHA: commit, VERCEL_GIT_REPO_OWNER: owner, VERCEL_GIT_REPO_SLUG: repo } = process.env;

const nextConfig: NextConfig = {
  env: {
    BUILD_COMMIT: commit?.slice(0, 7) ?? "lokal",
    BUILD_TIME: new Date().toISOString(),
    REPO_URL: owner && repo ? `https://github.com/${owner}/${repo}` : "",
    // Hanya tandanya. Kodenya sendiri rahasia dan tidak boleh ikut tertanam.
    HAS_JUDGE_CODE: process.env.DEMO_JUDGE_CODE ? "1" : "",
  },
  poweredByHeader: false,
  headers: () => [{ source: "/:path*", headers: securityHeaders({ isDevelopment: process.env.NODE_ENV === "development" }) }],
  // Next biasanya menyisipkan skrip ke HTML. Dengan ini isinya jadi data, sehingga CSP bisa melarang semua skrip sisipan.
  experimental: { externalBrowserRuntime: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
