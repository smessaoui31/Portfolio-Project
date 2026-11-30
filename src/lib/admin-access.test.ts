import { expect, test } from "vitest";
import { adminAccess } from "./admin-access";

test("guests and customers get a 404, even with a second factor", () => {
  expect(adminAccess(null)).toBe("NOT_FOUND");
  expect(adminAccess(undefined)).toBe("NOT_FOUND");
  expect(adminAccess({ role: "USER", twoFactorEnabled: true })).toBe("NOT_FOUND");
});

test("an admin without a second factor is sent to set it up", () => {
  expect(adminAccess({ role: "ADMIN", twoFactorEnabled: false })).toBe("SETUP_TWO_FACTOR");
  expect(adminAccess({ role: "ADMIN" })).toBe("SETUP_TWO_FACTOR");
  expect(adminAccess({ role: "ADMIN", twoFactorEnabled: null })).toBe("SETUP_TWO_FACTOR");
});

test("an admin with a second factor is allowed", () => {
  expect(adminAccess({ role: "ADMIN", twoFactorEnabled: true })).toBe("ALLOWED");
});
