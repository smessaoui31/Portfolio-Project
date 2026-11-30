import { beforeEach, expect, test, vi } from "vitest";
import { resetDb } from "@/server/test/db";
import { makeOrder } from "@/server/test/fixtures";
import { POST } from "./route";

const state = vi.hoisted(() => ({ session: null as { user: { role: string; twoFactorEnabled?: boolean } } | null }));

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: async () => state.session } } }));
vi.mock("@/lib/clock", () => ({ now: () => new Date("2026-11-19T19:00:00Z") }));

const call = () => POST(new Request("http://localhost/api/admin/print-queue", { method: "POST" }));

beforeEach(async () => {
  state.session = null;
  await resetDb();
});

test("refuses anyone who is not an admin with a 404", async () => {
  state.session = { user: { role: "USER" } };
  expect((await call()).status).toBe(404);
  state.session = null;
  expect((await call()).status).toBe(404);
});

test("refuses an admin who has not set up the second factor yet", async () => {
  state.session = { user: { role: "ADMIN", twoFactorEnabled: false } };
  expect((await call()).status).toBe(404);
});

test("gives an admin the orders to print, once", async () => {
  state.session = { user: { role: "ADMIN", twoFactorEnabled: true } };
  const order = await makeOrder({ slotAt: new Date("2026-11-19T19:30:00Z") });
  const res = await call();
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  expect(await res.json()).toEqual({ orderIds: [order.id] });
  expect(await (await call()).json()).toEqual({ orderIds: [] });
});
