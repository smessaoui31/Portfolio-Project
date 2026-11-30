import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { auth } from "@/lib/auth";

/** Request headers carrying the session cookie of a fresh password sign-in. */
export async function signInHeaders(email: string, password: string): Promise<Headers> {
  const { headers } = await auth.api.signInEmail({ body: { email, password }, returnHeaders: true });
  const cookie = headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

/** Current 6-digit code for a Base32 secret, as an authenticator app computes it. */
export async function totpCode(base32Secret: string): Promise<string> {
  return createOTP(base32.decode(base32Secret.replace(/\s+/g, "").toUpperCase())).totp();
}

/** Turns the second factor on for an account with a password, as the security page does. */
export async function enableTwoFactorFor(email: string, password: string): Promise<{ secret: string; backupCodes: string[] }> {
  const headers = await signInHeaders(email, password);
  const enabled = await auth.api.enableTwoFactor({ body: { password }, headers });
  if (enabled.method !== "totp") throw new Error("Le plugin devait proposer une application d'authentification");
  const { totpURI, backupCodes } = enabled;
  const secret = new URL(totpURI).searchParams.get("secret");
  if (!secret) throw new Error("totpURI sans secret");
  await auth.api.verifyTOTP({ body: { code: await totpCode(secret) }, headers });
  return { secret, backupCodes };
}
