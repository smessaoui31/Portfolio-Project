import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { addFromMenu, checkoutPickupAtCounter, randomPhone } from "./helpers";

/** The full-screen oven that welcomes a new order: decorative, so found by its attribute. */
const intro = (page: Page) => page.locator("[data-oven-intro]");
const SENTENCE = (name: string) => `Bien reçue, ${name}. Ta commande est validée, on s'en occupe.`;

async function orderForPickup(page: Page, firstName: string) {
  await addFromMenu(page, "Margarita", 1);
  await checkoutPickupAtCounter(page, {
    firstName,
    email: `${firstName.toLowerCase()}@exemple.fr`,
  });
}

test("a new order is welcomed by the oven, once", async ({ page }) => {
  await orderForPickup(page, "Anouk");
  await expect(intro(page).getByText("Bien reçue, Anouk", { exact: true })).toBeVisible();
  await expect(intro(page).getByText("Touche pour passer")).toBeVisible();
  await expect(intro(page)).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText(SENTENCE("Anouk"))).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  expect(await intro(page).count()).toBe(0);
  await expect(page.getByText(SENTENCE("Anouk"))).toBeVisible();
});

test("reloading during the intro does not replay it", async ({ page }) => {
  await orderForPickup(page, "Rayan");
  await expect(intro(page)).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  expect(await intro(page).count()).toBe(0);
});

test("any key skips the intro", async ({ page }) => {
  await orderForPickup(page, "Yanis");
  await expect(intro(page).getByText("Bien reçue, Yanis", { exact: true })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(intro(page)).toHaveCount(0, { timeout: 1_500 });
});

test("with reduced motion the intro holds still, then leaves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await orderForPickup(page, "Maya");
  await expect(intro(page).locator('[data-part="say"]')).toHaveCSS("opacity", "1");
  await expect(intro(page)).toHaveCount(0, { timeout: 2_500 });
  await expect(page.getByText(SENTENCE("Maya"))).toBeVisible();
});

test("without JavaScript the intro steps aside on its own", async ({ page, browser }) => {
  await orderForPickup(page, "Noe");
  const url = page.url();
  const noScript = await browser.newContext({ javaScriptEnabled: false });
  const other = await noScript.newPage();
  await other.goto(url);
  await expect(intro(other)).toBeVisible();
  await expect(intro(other)).toBeHidden({ timeout: 8_000 });
  await expect(other.getByText(SENTENCE("Noe"))).toBeVisible();
  await noScript.close();
});

// Back from Stripe, the server confirms the payment before it answers: a slow answer must not
// cost the customer the pizza going in (the peel only shows while the animation plays).
test("a slow server answer still plays the whole welcome", async ({ page, browser }) => {
  await orderForPickup(page, "Lila");
  const url = page.url();
  const later = await browser.newContext();
  await later.route("**/suivi/**", async (route) => {
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.fulfill({ response });
  });
  const other = await later.newPage();
  await other.goto(url);
  await expect(intro(other).locator('[data-part="pull"]')).toHaveCSS("opacity", "1");
  await expect(intro(other)).toHaveCount(0, { timeout: 10_000 });
  await later.close();
});

test("scripts arriving late keep the still picture, without replaying it", async ({ page, browser }) => {
  await orderForPickup(page, "Romy");
  const url = page.url();
  const slow = await browser.newContext();
  await slow.route(/\/_next\/static\/chunks\/.*\.js/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    await route.continue();
  });
  const other = await slow.newPage();
  // Watches every frame: the peel must never show, and the words must still be there on the
  // first frame after the page is hydrated (when the CSS fallback that showed them is gone).
  await other.addInitScript(() => {
    const seen = window as unknown as { peelMax: number; sayOnHydration?: string };
    seen.peelMax = 0;
    const watch = () => {
      const root = document.querySelector("[data-oven-intro]");
      const peel = root?.querySelector('[data-part="pull"]');
      const say = root?.querySelector('[data-part="say"]');
      if (peel) seen.peelMax = Math.max(seen.peelMax, Number(getComputedStyle(peel).opacity));
      if (say && !root?.classList.contains("oven-intro-fallback") && seen.sayOnHydration === undefined)
        seen.sayOnHydration = getComputedStyle(say).opacity;
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await other.goto(url);
  await expect(intro(other).getByText("Bien reçue, Romy", { exact: true })).toBeVisible();
  await expect(intro(other)).toHaveCount(0, { timeout: 15_000 });
  const seen = await other.evaluate(() => {
    const { peelMax, sayOnHydration } = window as unknown as { peelMax: number; sayOnHydration?: string };
    return { peelMax, sayOnHydration };
  });
  expect(seen.peelMax).toBe(0);
  expect(seen.sayOnHydration).toBe("1");
  await slow.close();
});

test("an online payment is welcomed by the oven", async ({ page }) => {
  test.skip(process.env.E2E_STRIPE !== "1", "Needs real Stripe test keys in .env.test, E2E_STRIPE=1 and `stripe listen`.");
  await addFromMenu(page, "Margarita", 2);
  await page.goto("/commande");
  await page.getByRole("radio", { name: "Livraison" }).click();
  await page.getByLabel("Adresse", { exact: true }).fill("12 rue des Lois");
  await page.getByLabel("Code postal").fill("31100");
  await page.getByRole("button", { name: /~20:00/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByLabel("Prénom").fill("Zoe");
  await page.getByLabel("Téléphone").fill(randomPhone());
  await page.getByLabel("E-mail").fill("zoe@exemple.fr");
  await page.getByRole("button", { name: /^Payer/ }).click();
  const card = page.frameLocator("iframe[title*='paiement'], iframe[title*='payment']").first();
  await card.getByPlaceholder(/1234/).fill("4242424242424242");
  await card.getByPlaceholder(/MM/).fill("12 / 34");
  await card.getByPlaceholder(/CVC|Code/).fill("123");
  await page.getByRole("button", { name: /^Payer/ }).click();
  await expect(page).toHaveURL(/\/suivi\/.+paye=1/, { timeout: 60_000 });
  await expect(intro(page).getByText("Bien reçue, Zoe", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(intro(page)).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText("Livraison vers")).toBeVisible();
});
