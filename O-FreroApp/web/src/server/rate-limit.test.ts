import { beforeEach, expect, test } from "vitest";
import { hitRateLimit } from "./rate-limit";
import { resetDb } from "./test/db";

beforeEach(resetDb);

const T0 = new Date("2026-11-20T18:00:00Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);
const RULE = { max: 3, windowSeconds: 60 };

test("allows max hits in a window, then refuses", async () => {
  for (const s of [0, 1, 2]) expect(await hitRateLimit("ip:1", RULE, at(s))).toBe(true);
  expect(await hitRateLimit("ip:1", RULE, at(30))).toBe(false);
  expect(await hitRateLimit("ip:1", RULE, at(59))).toBe(false);
});

test("a new window starts once the previous one is over", async () => {
  for (const s of [0, 0, 0, 0]) await hitRateLimit("ip:1", RULE, at(s));
  expect(await hitRateLimit("ip:1", RULE, at(60))).toBe(true);
  expect(await hitRateLimit("ip:1", RULE, at(61))).toBe(true);
});

test("each key has its own count", async () => {
  for (const s of [0, 1, 2]) await hitRateLimit("ip:1", RULE, at(s));
  expect(await hitRateLimit("ip:1", RULE, at(3))).toBe(false);
  expect(await hitRateLimit("ip:2", RULE, at(3))).toBe(true);
});

test("simultaneous hits are all counted", async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => hitRateLimit("ip:1", RULE, at(0))));
  expect(results.filter(Boolean)).toHaveLength(3);
});
