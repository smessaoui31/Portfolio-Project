export type Header = { key: string; value: string };
type FrameAncestors = "'none'" | "'self'";

const STRIPE_SCRIPTS = "https://js.stripe.com https://*.js.stripe.com";

/** The kitchen station prints each ticket in a hidden iframe of its own site: only this page may be framed, and only by us. */
const SELF_FRAMED_PAGE = /^\/admin\/commandes\/[^/]+\/ticket\/?$/;

export function frameAncestorsFor(pathname: string): FrameAncestors {
  return SELF_FRAMED_PAGE.test(pathname) ? "'self'" : "'none'";
}

/**
 * Content-Security-Policy for one page view, set by src/proxy.ts. Only scripts carrying the page
 * nonce run; 'strict-dynamic' lets them load Stripe.js. Inline styles stay allowed (Motion, next/font).
 * No upgrade-insecure-requests: HSTS already forces HTTPS, and it would break http://localhost.
 */
export function contentSecurityPolicy(nonce: string, opts: { dev: boolean; frameAncestors?: FrameAncestors }): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${STRIPE_SCRIPTS}${opts.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self' https://api.stripe.com",
    // 'self': the kitchen station prints each ticket in a hidden iframe of the site (KitchenPrinter).
    `frame-src 'self' ${STRIPE_SCRIPTS} https://hooks.stripe.com`,
    `frame-ancestors ${opts.frameAncestors ?? "'none'"}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/** Headers sent on every route. `payment` stays allowed for Apple Pay and Google Pay in the Stripe iframe. */
export function staticSecurityHeaders(opts: { production: boolean }): Header[] {
  return [
    ...(opts.production ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
    // No other site may show ours in a frame (clickjacking on the admin, the checkout…).
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  ];
}

/** Tracking links carry a secret token: never send them to other sites. */
export const TRACKING_HEADERS: Header[] = [{ key: "Referrer-Policy", value: "no-referrer" }];

/**
 * The `headers()` list for next.config.ts. Next applies the last matching value per header key,
 * so the route entries stay after the site-wide one. The CSP itself comes from src/proxy.ts.
 */
export function securityHeaders(opts: { production: boolean }): { source: string; headers: Header[] }[] {
  return [
    { source: "/:path*", headers: staticSecurityHeaders(opts) },
    { source: "/suivi/:path*", headers: TRACKING_HEADERS },
    { source: "/livreur/:path*", headers: TRACKING_HEADERS },
    { source: "/admin/commandes/:id/ticket", headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
  ];
}
