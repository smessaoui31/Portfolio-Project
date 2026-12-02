import { expect, test } from "vitest";
import { svgTransform } from "./svg-transform";

test("a bare position is a translation", () => {
  expect(svgTransform({ x: 440, y: 320 })).toBe("translate(440 320)");
});

test("the full pose, in order", () => {
  expect(
    svgTransform({
      x: 204,
      y: 204,
      rotate: -14,
      skewX: 5,
      scaleX: 0.94,
      scaleY: 0.82,
    }),
  ).toBe("translate(204 204) rotate(-14) skewX(5) scale(0.94 0.82)");
});

test("rounds to two decimals", () => {
  expect(svgTransform({ x: 1.23456, y: -0.006, scaleX: 1.5, scaleY: 1.5 })).toBe("translate(1.23 -0.01) scale(1.5 1.5)");
});

test("never writes a negative zero", () => {
  expect(svgTransform({ x: -0.001, y: 0 })).toBe("translate(0 0)");
});
