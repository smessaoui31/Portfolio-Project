import { expect, test } from "vitest";
import { greeting } from "./welcome";

test("without a first name, the brothers just say hello", () => {
  for (const name of [null, undefined, "", "   "]) expect(greeting(name)).toBe("Salut, c'est les frères.");
});

test("a first name is trimmed and used", () => {
  expect(greeting(" Inès ")).toBe("Salut Inès, c'est les frères.");
});

test("a compound first name is kept whole", () => {
  expect(greeting("Marie-Christine")).toBe("Salut Marie-Christine, c'est les frères.");
});
