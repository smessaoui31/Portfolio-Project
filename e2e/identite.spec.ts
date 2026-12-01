import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { addFromMenu, checkoutPickupAtCounter, openCart } from "./helpers";

const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

test("the header shows the readable band of the logo", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "O'Frero Pizza, accueil" }).locator("img")).toHaveAttribute("src", /logo-bandeau/);
});

test("the header fits a 360 px phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  for (const path of ["/", "/carte"]) {
    await page.goto(path);
    expect(await pageWidth(page), path).toBeLessThanOrEqual(360);
    // "La carte" stays on one line next to the logo band.
    const lines = await page
      .getByRole("banner")
      .getByRole("link", { name: "La carte" })
      .evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      });
    expect(lines, path).toBe(1);
  }
});

test("the home page welcomes you at the counter", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Salut, c'est les frères.");
  // No tagline under the title: Sofian found it cluttered.
  await expect(page.getByText("O'Frero, pizzas au feu de bois")).toHaveCount(0);
  // OFRERO_NOW is a Thursday at 19:02 in Paris, during the 18:00-22:00 service.
  await expect(page.getByText("Le four est allumé · jusqu'à 22 h")).toBeVisible();
  await expect(page.locator("[data-oven='lit']")).toHaveCount(1);
});

test("the flames stay still for reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const iterations = await page.locator(".oven-flame").first().evaluate((el) => getComputedStyle(el).animationIterationCount);
  expect(iterations).toBe("1");
});

test("no horizontal scroll on the home page at 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await pageWidth(page)).toBeLessThanOrEqual(360);
});

/** The edition title ends above the order bar that covers the bottom of a phone screen. */
async function expectEditionOnFirstPhoneScreen(page: Page) {
  const box = await page.getByRole("heading", { level: 2, name: "La pizza de mémé" }).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y + box!.height).toBeLessThanOrEqual(812 - 96);
}

test("the edition shows on the first phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(page.getByText("En ce moment chez nous")).toBeVisible();
  await expectEditionOnFirstPhoneScreen(page);
});

test("the edition still shows with the last order card", async ({ page }) => {
  await addFromMenu(page, "Margarita", 1);
  await checkoutPickupAtCounter(page, { firstName: "Noé", email: "noe@exemple.fr" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Ta dernière commande" })).toBeVisible();
  await expectEditionOnFirstPhoneScreen(page);
});

test("the edition name shows on the first desktop screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 2, name: "La pizza de mémé" })).toBeInViewport({ ratio: 1 });
});

test("an empty cart speaks like the brothers", async ({ page }) => {
  await page.goto("/");
  await openCart(page);
  const cart = page.getByRole("dialog", { name: "Ton panier" });
  await expect(cart).toContainText("Rien pour l'instant. Choisis tes pizzas, on s'occupe du feu.");
  await expect(cart).toContainText("Elles sortent du four en 15 minutes.");
  await expect(cart.getByText(/Choisis/)).toHaveCount(1);
  await page.goto("/commande");
  await expect(page.getByText("Ton panier est vide. Choisis tes pizzas, on s'occupe du feu.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Voir la carte" })).toBeVisible();
});

test("the moving parts of the oven are drawn apart from the pencil filter", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".oven-flame").first()).toBeAttached();
  // A filter in the same <svg> as an animation is repainted on every frame.
  await expect(page.locator("svg:has(filter) .oven-flame, svg:has(filter) .oven-glow, svg:has(filter) .oven-smoke")).toHaveCount(0);
});
