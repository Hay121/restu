import type { NextConfig } from "next";

// Diisi Vercel saat build. Di komputer sendiri ketiganya kosong.
const { VERCEL_GIT_COMMIT_SHA: commit, VERCEL_GIT_REPO_OWNER: owner, VERCEL_GIT_REPO_SLUG: repo } = process.env;

const nextConfig: NextConfig = {
  // Ditanam ke halaman saat build, supaya footer menunjukkan versi yang sedang berjalan.
  env: {
    BUILD_COMMIT: commit?.slice(0, 7) ?? "lokal",
    BUILD_TIME: new Date().toISOString(),
    REPO_URL: owner && repo ? `https://github.com/${owner}/${repo}` : "",
  },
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
