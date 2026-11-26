import { describe, expect, it } from "vitest";
import { securityHeaders } from "./security-headers";

const entries = securityHeaders();
const site = entries.find((e) => e.source === "/:path*")!;
const ticket = entries.find((e) => e.source === "/admin/commandes/:id/ticket")!;
const value = (entry: { headers: { key: string; value: string }[] }, key: string) =>
  entry.headers.find((h) => h.key === key)?.value;
const directives = (csp: string | undefined) => (csp ?? "").split("; ");

describe("security headers", () => {
  it("forbids all framing site-wide", () => {
    expect(directives(value(site, "Content-Security-Policy"))).toContain("frame-ancestors 'none'");
    expect(value(site, "X-Frame-Options")).toBe("DENY");
  });

  it("lets only our own site frame the ticket page, and comes after the site-wide entry", () => {
    expect(entries.indexOf(ticket)).toBeGreaterThan(entries.indexOf(site));
    expect(directives(value(ticket, "Content-Security-Policy"))).toContain("frame-ancestors 'self'");
    expect(value(ticket, "X-Frame-Options")).toBe("SAMEORIGIN");
  });

  it("keeps the same CSP directives on both, except frame-ancestors", () => {
    const others = (e: typeof site) => directives(value(e, "Content-Security-Policy")).filter((d) => !d.startsWith("frame-ancestors"));
    expect(others(ticket)).toEqual(others(site));
    expect(others(site).length).toBeGreaterThan(0);
  });

  it("sends every other security header site-wide", () => {
    expect(value(site, "X-Content-Type-Options")).toBe("nosniff");
    expect(value(site, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(value(site, "Strict-Transport-Security")).toContain("max-age=");
    expect(value(site, "Permissions-Policy")).toContain("camera=()");
  });
});
