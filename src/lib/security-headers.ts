/**
 * Sent with every page. No full script CSP: Stripe's Payment Element and Apple Pay / Google Pay
 * load scripts and frames from several Stripe hosts. These rules break none of that.
 */
const cspDirectives = ["base-uri 'self'", "object-src 'none'"];

const csp = (frameAncestors: "'none'" | "'self'") => [`frame-ancestors ${frameAncestors}`, ...cspDirectives].join("; ");

/** The `headers()` list for next.config.ts. Next applies the last matching value per header key, so the ticket entry must stay last. */
export function securityHeaders() {
  return [
    {
      source: "/:path*",
      headers: [
        // No other site may show ours in a frame (clickjacking on the admin, the checkout…).
        { key: "Content-Security-Policy", value: csp("'none'") },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Strict-Transport-Security", value: "max-age=63072000" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
    {
      // The kitchen station prints each ticket in a hidden iframe of its own site: only this page may be framed, and only by us.
      source: "/admin/commandes/:id/ticket",
      headers: [
        { key: "Content-Security-Policy", value: csp("'self'") },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
      ],
    },
  ];
}
