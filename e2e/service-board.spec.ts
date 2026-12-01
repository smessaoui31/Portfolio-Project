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
  column(page, columnName).getByRole("listitem").filter({ hasText: new RegExp(`n°\\d{4} · ${firstName}\\b`) });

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

test("a call that fails puts the card back and the board keeps working", async ({ page, browser }) => {
  await pickupOrder(page, "Lou");
  const admin = await adminBoard(browser);
  // Server actions are POST requests to the page carrying a Next-Action header: cut them like a lost connection.
  await admin.route("**/admin", (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"] ? route.abort() : route.continue(),
  );
  await card(admin, "À préparer", "Lou").getByRole("button", { name: "Mettre au four" }).click();
  await expect(card(admin, "À préparer", "Lou")).toContainText("Le changement n'a pas pu être envoyé.");

  await admin.unroute("**/admin");
  await card(admin, "À préparer", "Lou").getByRole("button", { name: "Mettre au four" }).click();
  await expect(card(admin, "Au four", "Lou")).toBeVisible();
  await admin.close();
});

test("a second tap just after a move does not advance the card that slides up", async ({ page, browser }) => {
  await pickupOrder(page, "Basile");
  await pickupOrder(page, "Zia"); // same content and slot: Zia's card sits right under Basile's
  const admin = await adminBoard(browser);
  const basileButton = card(admin, "À préparer", "Basile").getByRole("button", { name: "Mettre au four" });
  await basileButton.scrollIntoViewIfNeeded(); // the column scrolls on its own
  const box = (await basileButton.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];

  await admin.mouse.click(x, y);
  await admin.waitForTimeout(200); // a human double tap
  await admin.mouse.click(x, y);
  await expect(card(admin, "Au four", "Basile")).toBeVisible();
  await admin.waitForTimeout(1_000);
  await expect(card(admin, "À préparer", "Zia")).toBeVisible();
  await admin.close();
});

test("on a wide screen each column scrolls on its own and its menu is not cut off", async ({ page, browser }) => {
  await pickupOrder(page, "Eli");
  const admin = await adminBoard(browser);
  await admin.setViewportSize({ width: 1280, height: 800 });
  await expect(column(admin, "À préparer").getByRole("list").first()).toHaveCSS("overflow-y", "auto");

  const eli = card(admin, "À préparer", "Eli");
  await eli.scrollIntoViewIfNeeded();
  await eli.getByRole("button", { name: /Plus d'actions pour la commande n°\d{4}/ }).click();
  await admin.getByRole("menuitem", { name: "Voir le détail" }).click();
  await expect(admin).toHaveURL(/\/admin\/commandes\/[\w-]+$/);
  await admin.close();
});

test("a new order covers the screen until someone touches it", async ({ page, browser }) => {
  const admin = await browser.newPage();
  await signIn(admin, testEnv.ADMIN_EMAIL!, testEnv.ADMIN_PASSWORD!);
  await admin.clock.install();
  await admin.goto("/admin");
  await expect(admin.getByText("Nouvelle", { exact: true })).toHaveCount(0); // nothing glows on page load

  await pickupOrder(page, "Ines");
  await admin.clock.fastForward(16_000); // the next check for new orders
  const alert = admin.getByRole("alertdialog", { name: "1 nouvelle commande" });
  await expect(alert).toBeVisible();
  await expect(alert).toContainText("Nouvelle commande");
  await admin.clock.fastForward(60_000); // it stays until someone touches the screen
  await expect(alert).toBeVisible();
  await alert.click({ position: { x: 20, y: 20 } }); // anywhere on the screen
  await expect(alert).toHaveCount(0);
  await expect(card(admin, "À préparer", "Ines").getByText("Nouvelle", { exact: true })).toBeVisible();

  await card(admin, "À préparer", "Ines").getByRole("button", { name: "Mettre au four" }).click();
  await expect(card(admin, "Au four", "Ines").getByText("Nouvelle", { exact: true })).toHaveCount(0);
  await admin.close();
});
