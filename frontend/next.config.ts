import type { NextConfig } from "next";

/**
 * Where `/api/*` is proxied to. In production the browser calls `/api/...` on the site's own
 * domain (set `NEXT_PUBLIC_API_BASE_URL=/api`), so the sign-in cookie belongs to that domain.
 * A cookie from a different site (Render) is blocked by Safari.
 */
const backendUrl = (
  process.env.BACKEND_URL?.trim() || "https://laura-bpoq.onrender.com"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/:path*`,
      },
    ];
  },
};

export default nextConfig;
