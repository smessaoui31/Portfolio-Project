import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { addFromMenu, checkoutPickupAtCounter, makeDeliveryOrder, signIn, testEnv } from "./helpers";

/** A guest pickup order paid at the counter, for 19:30 on the frozen end-to-end day. */
async function pickupOrder(page: Page, firstName: string) {
  await addFromMenu(page, "Margarita");
  await checkoutPickupAtCounter(page, { firstName, email: `${firstName.toLowerCase()}@exemple.fr` });
}

async function adminBoard(browser: Browser): Promise<Page> {
  const admin = await browser.newPage();
  await signIn(admin, testEnv.ADMIN_EMAIL!, testEnv.ADMIN_PASSWORD!);
  await admin.goto("/admin");
  return admin;
}

const column = (page: Page, name: string) => page.getByRole("region", { name });
const card = (page: Page, columnName: string, firstName: string) =>
  column(page, columnName).getByRole("listitem").filter({ hasText: `· ${firstName}` });

test("a pickup order goes from À préparer to done from its card", async ({ page, browser }) => {
  await pickupOrder(page, "Mila");
  const admin = await adminBoard(browser);

  const mila = card(admin, "À préparer", "Mila");
  await expect(mila).toContainText("19:30");
  await expect(mila).toContainText("Emporter");
  await expect(mila).toContainText("À encaisser");
  await expect(mila).toContainText("1× Margarita · Médium 26 cm");

  await mila.getByRole("button", { name: "Mettre au four" }).click();
  await expect(card(admin, "Au four", "Mila")).toBeVisible();
  await card(admin, "Au four", "Mila").getByRole("button", { name: "Prête" }).click();
  await expect(card(admin, "Prêtes", "Mila")).toBeVisible();
  await card(admin, "Prêtes", "Mila").getByRole("button", { name: "Récupérée" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: "· Mila" })).toHaveCount(0);
  await admin.close();
});

test("a delivery card shows the address and goes on the road", async ({ browser }) => {
  makeDeliveryOrder("Malo");
  const admin = await adminBoard(browser);

  const malo = card(admin, "À préparer", "Malo");
  await expect(malo).toContainText("Livraison");
  await expect(malo).toContainText("12 rue des Lois");
  await expect(malo).toContainText("31000 Toulouse");
  await expect(malo.getByTestId("address-line2")).toHaveCount(0);

  await malo.getByRole("button", { name: "Mettre au four" }).click();
  await card(admin, "Au four", "Malo").getByRole("button", { name: "Partie en livraison" }).click();
  await expect(card(admin, "En livraison", "Malo")).toBeVisible();
  await card(admin, "En livraison", "Malo").getByRole("button", { name: "Livrée" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: "· Malo" })).toHaveCount(0);
  await admin.close();
});

test("cancelling asks first, and dismissing keeps the order", async ({ page, browser }) => {
  await pickupOrder(page, "Sacha");
  const admin = await adminBoard(browser);
  const sacha = card(admin, "À préparer", "Sacha");

  admin.once("dialog", (dialog) => dialog.dismiss());
  await sacha.getByRole("button", { name: /Plus d'actions pour la commande n°\d{4}/ }).click();
  await sacha.getByRole("menuitem", { name: "Annuler la commande" }).click();
  await expect(sacha).toBeVisible();

  admin.once("dialog", (dialog) => dialog.accept());
  await sacha.getByRole("button", { name: /Plus d'actions pour la commande n°\d{4}/ }).click();
  await sacha.getByRole("menuitem", { name: "Annuler la commande" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: "· Sacha" })).toHaveCount(0);
  await admin.close();
});

test("a card changed on another device comes back with a message", async ({ page, browser }) => {
  await pickupOrder(page, "Nina");
  const first = await adminBoard(browser);
  const second = await adminBoard(browser);

  await card(first, "À préparer", "Nina").getByRole("button", { name: "Mettre au four" }).click();
  await expect(card(first, "Au four", "Nina")).toBeVisible();

  await card(second, "À préparer", "Nina").getByRole("button", { name: "Mettre au four" }).click();
  await expect(second.getByText("Ce changement n'est plus possible : la page a été mise à jour.")).toBeVisible();
  await expect(card(second, "Au four", "Nina")).toBeVisible();
  await first.close();
  await second.close();
});

test("on a phone the board shows one step at a time", async ({ browser }) => {
  const admin = await adminBoard(browser);
  await admin.setViewportSize({ width: 375, height: 812 });
  await admin.goto("/admin");

  await expect(admin.getByRole("radiogroup", { name: "Étape" })).toBeVisible();
  await expect(column(admin, "À préparer")).toBeVisible();
  await admin.getByRole("radio", { name: /^Au four/ }).click();
  await expect(column(admin, "Au four")).toBeVisible();
  await expect(column(admin, "À préparer")).toHaveCount(0);
  expect(await admin.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await admin.close();
});
