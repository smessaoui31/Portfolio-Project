import { expect, test } from "vitest";
import { safeNext } from "./redirect";

test("safeNext keeps internal paths only", () => {
  expect(safeNext("/compte")).toBe("/compte");
  expect(safeNext("/commande?etape=2")).toBe("/commande?etape=2");
  expect(safeNext(null)).toBe("/compte");
  expect(safeNext("//evil.com")).toBe("/compte");
  expect(safeNext("/\\evil.com")).toBe("/compte");
  expect(safeNext("https://evil.com")).toBe("/compte");
  expect(safeNext("javascript:alert(1)")).toBe("/compte");
});

test("safeNext refuses paths the browser turns into another host", () => {
  // Browsers drop tabs and newlines from URLs: "/\t/evil.com" becomes "//evil.com".
  expect(safeNext("/\t/evil.com")).toBe("/compte");
  expect(safeNext("/\n/evil.com")).toBe("/compte");
  expect(safeNext("/\r\n/evil.com")).toBe("/compte");
});
