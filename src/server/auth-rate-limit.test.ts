import { beforeEach, expect, test } from "vitest";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { purgeOldHits } from "./rate-hits";
import { resetDb } from "./test/db";

beforeEach(resetDb);

/** A failed sign-in sent through the real HTTP handler, as the browser does. */
async function signInFrom(ip: string): Promise<number> {
  const response = await auth.handler(
    new Request(`${env.BETTER_AUTH_URL}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: env.BETTER_AUTH_URL, "x-real-ip": ip },
      body: JSON.stringify({ email: "inconnu@exemple.fr", password: "mauvais-mot" }),
    }),
  );
  return response.status;
}

test("the eleventh sign-in from one address within 15 minutes is refused", async () => {
  for (let i = 0; i < 10; i++) expect(await signInFrom("203.0.113.9")).not.toBe(429);
  expect(await signInFrom("203.0.113.9")).toBe(429);
  const row = await prisma.rateLimit.findFirst();
  expect(row?.key).toContain("203.0.113.9|/sign-in/email");
});

test("each address has its own counter", async () => {
  for (let i = 0; i < 10; i++) await signInFrom("203.0.113.9");
  expect(await signInFrom("203.0.113.10")).not.toBe(429);
});

test("rate limit rows older than 24 hours are purged", async () => {
  const now = new Date();
  await prisma.rateLimit.create({ data: { id: "old", key: "198.51.100.1|/sign-in/email", count: 1, lastRequest: BigInt(now.getTime() - 25 * 3_600_000) } });
  await prisma.rateLimit.create({ data: { id: "recent", key: "198.51.100.2|/sign-in/email", count: 1, lastRequest: BigInt(now.getTime() - 60_000) } });
  await purgeOldHits(now);
  expect((await prisma.rateLimit.findMany()).map((r) => r.id)).toEqual(["recent"]);
});
