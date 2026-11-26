import { beforeEach, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import { resetDb } from "../test/db";
import { makeOrder } from "../test/fixtures";
import { claimPrintJobs } from "./print-queue";

const NOW = new Date("2026-11-19T19:00:00Z");

beforeEach(resetDb);

test("claims today's received orders once, lowest number first", async () => {
  const a = await makeOrder({ slotAt: new Date("2026-11-19T19:30:00Z") });
  const b = await makeOrder({ slotAt: new Date("2026-11-19T18:45:00Z") });
  expect(await claimPrintJobs(NOW)).toEqual([a.id, b.id]);
  expect(await claimPrintJobs(NOW)).toEqual([]);
  expect((await prisma.order.findUniqueOrThrow({ where: { id: a.id } })).printedAt).toEqual(NOW);
});

test("leaves other statuses, other Paris days and printed orders alone", async () => {
  for (const status of ["PENDING_PAYMENT", "IN_OVEN", "CANCELLED", "FAILED"] as const) await makeOrder({ status });
  await makeOrder({ slotAt: new Date("2026-11-18T19:00:00Z") }); // yesterday
  await makeOrder({ slotAt: new Date("2026-11-19T23:30:00Z") }); // 00:30 on the 20th in Paris
  await prisma.order.update({ where: { id: (await makeOrder()).id }, data: { printedAt: NOW } });
  const lateTonight = await makeOrder({ slotAt: new Date("2026-11-19T22:30:00Z") }); // 23:30 in Paris
  expect(await claimPrintJobs(NOW)).toEqual([lateTonight.id]);
});

test("an online order prints once its payment is confirmed", async () => {
  const order = await makeOrder({ status: "PENDING_PAYMENT", paymentMethod: "ONLINE" });
  expect(await claimPrintJobs(NOW)).toEqual([]);
  await prisma.order.update({ where: { id: order.id }, data: { status: "RECEIVED" } });
  expect(await claimPrintJobs(NOW)).toEqual([order.id]);
});

test("two simultaneous claims never get the same order", async () => {
  for (let i = 0; i < 5; i++) await makeOrder();
  const [first, second] = await Promise.all([claimPrintJobs(NOW), claimPrintJobs(NOW)]);
  expect([...first, ...second]).toHaveLength(5);
  expect(new Set([...first, ...second]).size).toBe(5);
});
