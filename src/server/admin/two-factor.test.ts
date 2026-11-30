import { beforeEach, expect, test, vi } from "vitest";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { resetDb } from "../test/db";
import { enableTwoFactorFor, signInHeaders, totpCode } from "../test/auth";
import { resetTwoFactor } from "./two-factor";

vi.mock("@/lib/email", () => ({ sendEmail: async () => ({ delivered: false }) }));

const EMAIL = "patron@exemple.fr";
const PASSWORD = "motdepasse-solide";

beforeEach(async () => {
  await resetDb();
  await auth.api.signUpEmail({ body: { email: EMAIL, password: PASSWORD, name: "Patron" } });
});

const user = () => prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });

test("the plugin turns two-factor on after the first code", async () => {
  await enableTwoFactorFor(EMAIL, PASSWORD);
  const u = await user();
  expect(u.twoFactorEnabled).toBe(true);
  expect(await prisma.twoFactor.count({ where: { userId: u.id } })).toBe(1);

  const signIn = await auth.api.signInEmail({ body: { email: EMAIL, password: PASSWORD } });
  expect(signIn).toMatchObject({ twoFactorRedirect: true });
  expect(signIn).not.toHaveProperty("token");
});

test("reset removes the second factor and the sessions", async () => {
  await enableTwoFactorFor(EMAIL, PASSWORD);
  expect(await resetTwoFactor(EMAIL)).toBe(true);
  const u = await user();
  expect(u.twoFactorEnabled).toBe(false);
  expect(await prisma.twoFactor.count({ where: { userId: u.id } })).toBe(0);
  expect(await prisma.session.count({ where: { userId: u.id } })).toBe(0);

  const signIn = await auth.api.signInEmail({ body: { email: EMAIL, password: PASSWORD } });
  expect(signIn).not.toHaveProperty("twoFactorRedirect");
});

test("reset also forgets the trusted devices", async () => {
  const { secret } = await enableTwoFactorFor(EMAIL, PASSWORD);
  const challenge = await signInHeaders(EMAIL, PASSWORD); // carries the two-factor challenge cookie
  await auth.api.verifyTOTP({ body: { code: await totpCode(secret), trustDevice: true }, headers: challenge });
  const u = await user();
  const trusted = () => prisma.verification.count({ where: { value: u.id, identifier: { startsWith: "trust-device-" } } });
  expect(await trusted()).toBe(1);

  await resetTwoFactor(EMAIL);
  expect(await trusted()).toBe(0);
});

test("reset of an unknown e-mail returns false", async () => {
  expect(await resetTwoFactor("personne@exemple.fr")).toBe(false);
});
