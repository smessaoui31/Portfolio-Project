import { expect, test } from "@playwright/test";
import { addFromMenu, checkoutPickupAtCounter } from "./helpers";

test("security headers are sent", async ({ page }) => {
  const home = await page.goto("/");
  const headers = home!.headers();
  expect(headers["content-security-policy"]).toContain("'nonce-");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["strict-transport-security"]).toBeDefined();

  await addFromMenu(page, "Margarita");
  await checkoutPickupAtCounter(page, { firstName: "Hugo", email: "hugo@exemple.fr" });
  const tracking = await page.reload();
  expect(tracking!.headers()["referrer-policy"]).toBe("no-referrer");
});

test("pages hydrate without script policy violations", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Content Security Policy")) violations.push(message.text());
  });

  await page.goto("/");
  await page.goto("/carte");
  await page.getByRole("button", { name: /^Margarita,/ }).click();
  await expect(page.getByRole("button", { name: /Ajouter au panier/ })).toBeVisible();
  await page.goto("/commande");
  const missing = await page.goto("/nexiste-pas");
  expect(missing!.status()).toBe(404);
  await expect(page.locator("body")).toBeVisible();

  expect(violations).toEqual([]);
});
