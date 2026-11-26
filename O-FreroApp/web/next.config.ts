import type { NextConfig } from "next";

/**
 * Sent with every page. No full script CSP: Stripe's Payment Element and Apple Pay / Google Pay
 * load scripts and frames from several Stripe hosts. These rules break none of that.
 */
const securityHeaders = [
  // No other site may show ours in a frame (clickjacking on the admin, the checkout…).
  // The one exception is the ticket page below, which the kitchen station frames itself.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** The kitchen station prints each ticket in a hidden iframe of its own site, so only this page may be framed, and only by us. */
const ticketHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/commandes/:id/ticket", headers: ticketHeaders },
    ];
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
