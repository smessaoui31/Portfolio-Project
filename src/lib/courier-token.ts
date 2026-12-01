import { createHmac, timingSafeEqual } from "node:crypto";

const SIGNATURE_LENGTH = 32;

function signature(orderId: string, secret: string): string {
  return createHmac("sha256", secret).update(`courier:${orderId}`).digest("base64url").slice(0, SIGNATURE_LENGTH);
}

/** Secret link of the courier for one order: `<orderId>.<signature>`. Distinct from the customer's tracking token. */
export function signCourierToken(orderId: string, secret: string): string {
  return `${orderId}.${signature(orderId, secret)}`;
}

/** The order id of a courier token, or null when the token was not signed with this secret. */
export function verifyCourierToken(token: string, secret: string): string | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const orderId = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(signature(orderId, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return orderId;
}
