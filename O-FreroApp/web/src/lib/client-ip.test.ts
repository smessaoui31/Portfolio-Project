import { expect, test } from "vitest";
import { ipFromHeaders } from "./client-ip";

test("takes the first address of x-forwarded-for", () => {
  expect(ipFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
});

test("falls back to x-real-ip, then to one shared key", () => {
  expect(ipFromHeaders(new Headers({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
  expect(ipFromHeaders(new Headers())).toBe("unknown");
});
