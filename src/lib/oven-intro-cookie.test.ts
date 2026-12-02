import { expect, test } from "vitest";
import { addSeenToken, parseSeenTokens } from "./oven-intro-cookie";

/** A valid tracking token of 19 characters, numbered. */
const T = (n: number) => `tok${String(n).padStart(2, "0")}${"x".repeat(14)}`;

test("an absent cookie remembers nothing", () => {
  expect(parseSeenTokens(undefined)).toEqual([]);
});

test("reads tokens oldest first", () => {
  expect(parseSeenTokens(`${T(1)}.${T(2)}`)).toEqual([T(1), T(2)]);
});

test("drops malformed entries", () => {
  expect(parseSeenTokens(`${T(1)}..<script>.short.${T(2)}`)).toEqual([T(1), T(2)]);
});

test("adds a token last", () => {
  expect(addSeenToken(T(1), T(2))).toBe(`${T(1)}.${T(2)}`);
});

test("adding a known token moves it last without duplicate", () => {
  expect(addSeenToken(`${T(1)}.${T(2)}`, T(1))).toBe(`${T(2)}.${T(1)}`);
});

test("keeps the 10 most recent", () => {
  const full = Array.from({ length: 10 }, (_, i) => T(i)).join(".");
  expect(parseSeenTokens(addSeenToken(full, T(10)))).toEqual(Array.from({ length: 10 }, (_, i) => T(i + 1)));
});

test("a malformed cookie is rewritten clean", () => {
  expect(addSeenToken("%%%.;", T(3))).toBe(T(3));
});
