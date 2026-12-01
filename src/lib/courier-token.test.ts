import { expect, test } from "vitest";
import { signCourierToken, verifyCourierToken } from "./courier-token";

const SECRET = "s".repeat(32);

test("a signed token gives its order back", () => {
  const token = signCourierToken("cmorder1", SECRET);
  expect(token).toMatch(/^cmorder1\.[\w-]{32}$/);
  expect(verifyCourierToken(token, SECRET)).toBe("cmorder1");
});

test("a forged, foreign or tracking token gives nothing", () => {
  const token = signCourierToken("cmorder1", SECRET);
  expect(verifyCourierToken(token.replace("cmorder1", "cmorder2"), SECRET)).toBeNull();
  expect(verifyCourierToken(`${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`, SECRET)).toBeNull();
  expect(verifyCourierToken(token, "t".repeat(32))).toBeNull();
  // Shape of a customer's tracking token: base64url, no dot.
  expect(verifyCourierToken("k3J9xQ2mPq8vT1aYzR5bN7cW4eF6gH0j", SECRET)).toBeNull();
  expect(verifyCourierToken("", SECRET)).toBeNull();
});
