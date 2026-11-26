import { headers } from "next/headers";

/**
 * Visitor's IP address. On Vercel, x-forwarded-for and x-real-ip are set by Vercel's edge,
 * which overwrites whatever the browser sent, so they cannot be spoofed. Behind another host,
 * check that its proxy does the same before relying on this.
 */
export function ipFromHeaders(h: Headers): string {
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "unknown";
}

export async function clientIp(): Promise<string> {
  return ipFromHeaders(await headers());
}
