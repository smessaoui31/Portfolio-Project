import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { addFromMenu, randomPhone, signIn, testEnv } from "./helpers";

test("delivery checks the postal code against the zones", async ({ page }) => {
  await addFromMenu(page, "Margarita", 2);
  await page.goto("/commande");
  await page.getByRole("radio", { name: "Livraison" }).click();
  await page.getByLabel("Adresse", { exact: true }).fill("12 rue des Lois");

  await page.getByLabel("Code postal").fill("75001");
  await expect(page.getByText(/Nous ne livrons pas encore à cette adresse/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Passer en retrait" })).toBeVisible();

  await page.getByLabel("Code postal").fill("31 100");
  await expect(page.getByText(/Zone livrée · frais 3,00/)).toBeVisible();
  await page.getByRole("button", { name: /~20:00/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByText("Livraison", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("radio", { name: /Payer au retrait/ })).toHaveCount(0);
});

const STRIPE_SKIP = "Needs real Stripe test keys in .env.test, E2E_STRIPE=1 and `stripe listen` forwarding to /api/stripe/webhook.";

/** Two Margarita delivered to Toulouse (21,00 € with the fee), paid with a Stripe test card (4242 by default). */
async function payDeliveryOnline(page: Page, firstName: string, cardNumber = "4242424242424242") {
  await addFromMenu(page, "Margarita", 2);
  await page.goto("/commande");
  await page.getByRole("radio", { name: "Livraison" }).click();
  await page.getByLabel("Adresse", { exact: true }).fill("12 rue des Lois");
  await page.getByLabel("Code postal").fill("31100");
  await page.getByRole("button", { name: /~20:00/ }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByLabel("Prénom").fill(firstName);
  await page.getByLabel("Téléphone").fill(randomPhone());
  await page.getByLabel("E-mail").fill(`${firstName.toLowerCase()}@exemple.fr`);
  await page.getByRole("button", { name: /^Payer/ }).click();
  const card = page.frameLocator("iframe[title*='paiement'], iframe[title*='payment']").first();
  await card.getByPlaceholder(/1234/).fill(cardNumber);
  await card.getByPlaceholder(/MM/).fill("12 / 34");
  await card.getByPlaceholder(/CVC|Code/).fill("123");
  await page.getByRole("button", { name: /^Payer/ }).click();
  await expect(page).toHaveURL(/\/suivi\/.+paye=1/, { timeout: 60_000 });
  await expect(page.getByText("Livraison vers")).toBeVisible({ timeout: 60_000 });
}

test("pays a delivery online with a Stripe test card", async ({ page }) => {
  test.skip(process.env.E2E_STRIPE !== "1", STRIPE_SKIP);
  await payDeliveryOnline(page, "Sam");
});

/** The admin, in a page of their own, cancels the customer's order: it is now to refund. */
async function cancelAsAdmin(browser: Browser, firstName: string): Promise<Page> {
  const admin = await browser.newPage();
  admin.on("dialog", (dialog) => dialog.accept());
  await signIn(admin, testEnv.ADMIN_EMAIL!, testEnv.ADMIN_PASSWORD!);
  await admin.goto("/admin/commandes");
  await admin.getByRole("link", { name: new RegExp(`· ${firstName}`) }).first().click();
  await admin.getByRole("button", { name: "Annuler la commande" }).click();
  await expect(admin.getByText("À REMBOURSER", { exact: true })).toBeVisible();
  return admin;
}

test("the admin refunds a cancelled delivery paid online", async ({ page, browser }) => {
  test.skip(process.env.E2E_STRIPE !== "1", STRIPE_SKIP);
  await payDeliveryOnline(page, "Margaux");

  const admin = await cancelAsAdmin(browser, "Margaux");
  await admin.getByRole("button", { name: /^Rembourser 21,00/ }).click();
  await expect(admin.getByText("REMBOURSÉE", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(admin.getByRole("button", { name: /^Rembourser/ })).toHaveCount(0);
  await admin.close();
});

test("a disputed payment Stripe will not refund is settled by hand", async ({ page, browser }) => {
  test.skip(process.env.E2E_STRIPE !== "1", STRIPE_SKIP);
  await payDeliveryOnline(page, "Dora", "4000000000000259");

  const admin = await cancelAsAdmin(browser, "Dora");
  await expect(admin.getByRole("button", { name: "Marquer comme réglée" })).toHaveCount(0);
  await admin.getByRole("button", { name: /^Rembourser 21,00/ }).click();
  await expect(admin.getByText(/^Stripe a refusé le remboursement/)).toBeVisible({ timeout: 30_000 });
  await admin.getByRole("button", { name: "Marquer comme réglée" }).click();
  await expect(admin.getByText("REMBOURSÉE", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(admin.getByText("Réglée à la main, sans remboursement par Stripe")).toBeVisible();
  await expect(admin.getByRole("button", { name: /^Rembourser/ })).toHaveCount(0);
  await admin.close();
});
