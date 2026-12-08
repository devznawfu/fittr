/** @type {import('next').NextConfig} */

// Security headers on every page. Proxied /api responses skip these (rewrites
// pass the backend's own headers through), so Flask sets its own: see
// backend/app/__init__.py. The access token lives in
// sessionStorage, so the Content-Security-Policy is the backstop against XSS:
// only our own scripts run. It is production-only because `next dev` needs
// eval for fast refresh.
const isProd = process.env.NODE_ENV === "production";

const csp = [
  "default-src 'self'",
  "script-src 'self'",
  // React style={{...}} props are inline styles.
  "style-src 'self' 'unsafe-inline'",
  // Google profile pictures; data:/blob: for canvas snapshots of the camera.
  "img-src 'self' data: blob: https://*.googleusercontent.com",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // The camera (guided capture) and location (weather) are ours only.
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()" },
  ...(isProd
    ? [
        { key: "Content-Security-Policy", value: csp },
        // The live site is HTTPS only (Force TLS on the DCISM panel).
        { key: "Strict-Transport-Security", value: "max-age=15552000" },
      ]
    : []),
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // A second dev server (e.g. a throwaway verification run next to your own
  // `npm run dev`) must not share .next with the first one: set NEXT_DIST_DIR.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    unoptimized: true,
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.INTERNAL_API_URL || "http://localhost:5000"}/api/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
