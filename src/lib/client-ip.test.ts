import { expect, test } from "vitest";
import { clientIp, IP_HEADERS } from "./client-ip";

const ip = (headers: Record<string, string>) => clientIp(new Headers(headers));

test("reads x-real-ip first, then x-forwarded-for", () => {
  expect(IP_HEADERS).toEqual(["x-real-ip", "x-forwarded-for"]);
  expect(ip({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.2" })).toBe("203.0.113.7");
  expect(ip({ "x-forwarded-for": "198.51.100.2" })).toBe("198.51.100.2");
});

test("a list of addresses is not trusted", () => {
  expect(ip({ "x-forwarded-for": "198.51.100.2, 10.0.0.1" })).toBeNull();
});

test("an invalid value falls through to the next header", () => {
  expect(ip({ "x-real-ip": "nope", "x-forwarded-for": "198.51.100.2" })).toBe("198.51.100.2");
});

test("IPv6 is accepted", () => {
  expect(ip({ "x-real-ip": "2001:db8::1" })).toBe("2001:db8::1");
});

test("no header gives null", () => {
  expect(ip({})).toBeNull();
});
