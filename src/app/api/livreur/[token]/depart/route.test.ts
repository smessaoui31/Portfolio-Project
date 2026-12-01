import { beforeEach, expect, test } from "vitest";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { signCourierToken } from "@/lib/courier-token";
import { resetDb } from "@/server/test/db";
import { makeOrder } from "@/server/test/fixtures";
import { POST } from "./route";

const call = (token: string) =>
  POST(new Request(`http://localhost/api/livreur/${token}/depart`, { method: "POST" }), { params: Promise.resolve({ token }) });

beforeEach(async () => {
  await resetDb();
});

test("a forged token gets a 404", async () => {
  const order = await makeOrder({ mode: "DELIVERY" });
  const res = await call(`${order.id}.forged`);
  expect(res.status).toBe(404);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("RECEIVED");
});

test("a valid token sends the order out", async () => {
  const order = await makeOrder({ mode: "DELIVERY", status: "IN_OVEN" });
  const res = await call(signCourierToken(order.id, env.BETTER_AUTH_SECRET));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
  expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("OUT_FOR_DELIVERY");
  const log = await prisma.orderLog.findFirstOrThrow({ where: { orderId: order.id, status: "OUT_FOR_DELIVERY" } });
  expect(log.createdBy).toBe("Livreur (QR)");
});

test("a cancelled order gets a 409", async () => {
  const order = await makeOrder({ mode: "DELIVERY", status: "CANCELLED" });
  const res = await call(signCourierToken(order.id, env.BETTER_AUTH_SECRET));
  expect(res.status).toBe(409);
  expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("CANCELLED");
});
