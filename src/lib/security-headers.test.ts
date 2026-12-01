import { describe, expect, test } from "vitest";
import { contentSecurityPolicy, frameAncestorsFor, securityHeaders, staticSecurityHeaders, TRACKING_HEADERS } from "./security-headers";

const directives = (csp: string) => csp.split("; ");

describe("script policy", () => {
  test("the script policy allows the page nonce and Stripe only", () => {
    const csp = contentSecurityPolicy("abc", { dev: false });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic' https://js.stripe.com https://*.js.stripe.com");
    expect(csp).toContain("connect-src 'self' https://api.stripe.com");
    // 'self': the kitchen station prints each ticket in a hidden iframe of the site.
    expect(csp).toContain("frame-src 'self' https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com");
    for (const directive of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) {
      expect(csp).toContain(directive);
    }
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  test("development adds unsafe-eval for React", () => {
    expect(contentSecurityPolicy("abc", { dev: true })).toContain("'unsafe-eval'");
  });

  test("only the ticket page may be framed, and only by the site itself", () => {
    expect(frameAncestorsFor("/admin/commandes/abc123/ticket")).toBe("'self'");
    for (const path of ["/", "/admin/commandes", "/admin/commandes/abc123", "/admin/commandes/abc123/ticket/x", "/suivi/tok"]) {
      expect(frameAncestorsFor(path)).toBe("'none'");
    }
  });

  test("the ticket page keeps the same directives, except frame-ancestors", () => {
    const others = (csp: string) => directives(csp).filter((d) => !d.startsWith("frame-ancestors"));
    const ticket = contentSecurityPolicy("abc", { dev: false, frameAncestors: "'self'" });
    expect(directives(ticket)).toContain("frame-ancestors 'self'");
    expect(others(ticket)).toEqual(others(contentSecurityPolicy("abc", { dev: false })));
  });
});

describe("static headers", () => {
  const entries = securityHeaders({ production: true });
  const site = entries.find((e) => e.source === "/:path*")!;
  const ticket = entries.find((e) => e.source === "/admin/commandes/:id/ticket")!;
  const value = (entry: { headers: { key: string; value: string }[] }, key: string) => entry.headers.find((h) => h.key === key)?.value;

  test("static headers", () => {
    const production = staticSecurityHeaders({ production: true });
    expect(production).toEqual(
      expect.arrayContaining([
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
      ]),
    );
    expect(staticSecurityHeaders({ production: false }).map((h) => h.key)).not.toContain("Strict-Transport-Security");
    expect(production.some((h) => h.value.includes("payment"))).toBe(false);
  });

  test("forbids all framing site-wide", () => {
    expect(value(site, "X-Frame-Options")).toBe("DENY");
  });

  test("lets only our own site frame the ticket page, and comes after the site-wide entry", () => {
    expect(entries.indexOf(ticket)).toBeGreaterThan(entries.indexOf(site));
    expect(value(ticket, "X-Frame-Options")).toBe("SAMEORIGIN");
  });

  test("tracking pages send no referrer, after the site-wide entry", () => {
    expect(TRACKING_HEADERS).toEqual([{ key: "Referrer-Policy", value: "no-referrer" }]);
    const tracking = entries.find((e) => e.source === "/suivi/:path*")!;
    expect(entries.indexOf(tracking)).toBeGreaterThan(entries.indexOf(site));
  });

  test("the courier page never sends its secret link to other sites", () => {
    const courier = entries.find((e) => e.source === "/livreur/:path*");
    expect(courier?.headers).toEqual(TRACKING_HEADERS);
    expect(entries.indexOf(courier!)).toBeGreaterThan(entries.indexOf(site));
  });

  test("no CSP in the static list: src/proxy.ts sets it with the nonce", () => {
    expect(entries.flatMap((e) => e.headers).map((h) => h.key)).not.toContain("Content-Security-Policy");
  });
});
