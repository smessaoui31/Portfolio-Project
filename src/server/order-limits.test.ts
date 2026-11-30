import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { prisma } from "@/lib/db";
import { runSeed } from "../../prisma/seed";
import { placeOrder } from "./orders";
import { resetDb } from "./test/db";

vi.mock("@/lib/email", () => ({ sendEmail: async () => ({ delivered: false }) }));
vi.mock("@/server/payments", () => ({
  isOnlinePaymentEnabled: () => true,
  createPaymentIntent: vi.fn(async () => ({ intentId: `pi_test_${Math.random()}`, clientSecret: "cs_test" })),
  cancelPaymentIntent: async () => {},
  retrievePaymentIntentStatus: async () => "requires_payment_method",
}));

const NOW = new Date("2026-11-19T18:02:00Z"); // Thursday 19:02 in Paris
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000);
let LINE: Record<string, unknown> = {};

beforeAll(async () => {
  await resetDb();
  await runSeed(prisma);
  const marg = await prisma.product.findFirstOrThrow({ where: { name: "Margarita" } });
  const size = await prisma.productOptionGroup.findFirstOrThrow({
    where: { productId: marg.id, group: { name: "Taille" } },
    include: { group: { include: { options: true } } },
  });
  const medium = size.group.options.find((o) => o.name === "Médium 26 cm")!;
  LINE = { productId: marg.id, quantity: 1, cooking: "NORMAL", supplementIds: [], choices: [{ slotId: size.id, optionId: medium.id }] };
});

beforeEach(async () => {
  await prisma.rateHit.deleteMany();
});

let n = 0;
/** A pickup order paid at the counter, with a fresh phone and e-mail unless given. */
const pickup = (over: { phone?: string; email?: string; paymentMethod?: string; website?: string } = {}) => {
  n++;
  return {
    mode: "PICKUP",
    slotAt: "asap",
    paymentMethod: over.paymentMethod ?? "AT_PICKUP",
    customer: { firstName: "Léa", phone: over.phone ?? `07${String(n).padStart(8, "0")}`, email: over.email ?? `client${n}@exemple.fr` },
    lines: [LINE],
    ...(over.website === undefined ? {} : { website: over.website }),
  };
};
const place = (input: unknown, now = NOW, ip: string | null = null) => placeOrder(input, { userId: null, now, ip });

test("a fourth pickup order with the same phone within an hour is refused", async () => {
  for (let i = 0; i < 3; i++) expect(await place(pickup({ phone: "06 12 34 56 78" }))).toMatchObject({ ok: true });
  const refused = await place(pickup({ phone: "06 12 34 56 78" }));
  expect(refused).toMatchObject({ ok: false, error: "RATE_LIMITED" });
  expect(!refused.ok && refused.message).toContain("06 15 80 51 47");
  expect(await place(pickup({ phone: "06 12 34 56 78" }), minutes(61))).toMatchObject({ ok: true });
});

test("ten simultaneous pickup orders with the same phone give exactly three orders", async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => place(pickup({ phone: "06 12 34 56 78" }))));
  expect(results.filter((r) => r.ok)).toHaveLength(3);
  expect(results.filter((r) => !r.ok && r.error === "RATE_LIMITED")).toHaveLength(7);
  expect(await prisma.rateHit.count()).toBe(6); // phone + e-mail for each of the three orders
});

test("a fourth pickup order with the same e-mail within an hour is refused", async () => {
  for (let i = 0; i < 3; i++) expect(await place(pickup({ email: "lea@exemple.fr" }))).toMatchObject({ ok: true });
  expect(await place(pickup({ email: "LEA@exemple.fr" }))).toMatchObject({ ok: false, error: "RATE_LIMITED" });
});

test("a sixth pickup order from the same IP within 15 minutes is refused", async () => {
  for (let i = 0; i < 5; i++) expect(await place(pickup(), NOW, "203.0.113.7")).toMatchObject({ ok: true });
  expect(await place(pickup(), NOW, "203.0.113.7")).toMatchObject({ ok: false, error: "RATE_LIMITED" });
  expect(await place(pickup(), minutes(16), "203.0.113.7")).toMatchObject({ ok: true });
});

test("+33 and spaces count as the same number", async () => {
  expect(await place(pickup({ phone: "06 12 34 56 78" }))).toMatchObject({ ok: true });
  expect(await place(pickup({ phone: "06 12 34 56 78" }))).toMatchObject({ ok: true });
  expect(await place(pickup({ phone: "+33 6 12 34 56 78" }))).toMatchObject({ ok: true });
  expect(await place(pickup({ phone: "0612345678" }))).toMatchObject({ ok: false, error: "RATE_LIMITED" });
});

test("online orders are not limited", async () => {
  for (let i = 0; i < 4; i++) {
    expect(await place(pickup({ phone: "06 12 34 56 78", paymentMethod: "ONLINE" }), NOW, "203.0.113.7")).toMatchObject({ ok: true });
  }
  expect(await prisma.rateHit.count()).toBe(0);
});

test("an unknown IP skips the IP limit", async () => {
  for (let i = 0; i < 6; i++) expect(await place(pickup())).toMatchObject({ ok: true });
});

test("a filled honeypot is refused and not counted", async () => {
  expect(await place(pickup({ website: "http://spam.example" }), NOW, "203.0.113.7")).toMatchObject({ ok: false, error: "VALIDATION" });
  expect(await prisma.rateHit.count()).toBe(0);
});

test("a refused order is not counted", async () => {
  for (let i = 0; i < 3; i++) await place(pickup({ phone: "06 12 34 56 78" }));
  const before = await prisma.rateHit.count();
  expect(await place(pickup({ phone: "06 12 34 56 78" }))).toMatchObject({ ok: false, error: "RATE_LIMITED" });
  expect(await prisma.rateHit.count()).toBe(before);
});

test("counters hold no clear data", async () => {
  expect(await place(pickup({ phone: "06 12 34 56 78", email: "lea@exemple.fr" }), NOW, "203.0.113.7")).toMatchObject({ ok: true });
  const keys = (await prisma.rateHit.findMany()).map((r) => r.key);
  expect(keys).toHaveLength(3);
  for (const key of keys) expect(key).toMatch(/^[0-9a-f]{64}$/);
});

test("rows older than 24 hours are purged", async () => {
  await prisma.rateHit.create({ data: { key: "old", createdAt: new Date(NOW.getTime() - 25 * 3_600_000) } });
  expect(await place(pickup())).toMatchObject({ ok: true });
  expect(await prisma.rateHit.count({ where: { key: "old" } })).toBe(0);
});
