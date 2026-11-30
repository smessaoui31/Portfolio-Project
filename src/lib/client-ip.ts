import { isIP } from "node:net";

/**
 * Headers that carry the client address, in order. Vercel sets both itself, with the client
 * address only. Behind another host, put the header of the trusted proxy first.
 * Better Auth reads the same list (src/lib/auth.ts), so both counters see the same address.
 */
export const IP_HEADERS = ["x-real-ip", "x-forwarded-for"] as const;

/** Client address, or null when no header holds exactly one valid address. */
export function clientIp(headers: Headers): string | null {
  for (const name of IP_HEADERS) {
    const value = headers.get(name)?.trim();
    if (value && isIP(value)) return value;
  }
  return null;
}
