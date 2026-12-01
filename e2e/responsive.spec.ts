import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import {
  ADMIN_TOTP_FILE,
  addFromMenu,
  checkoutPickupAtCounter,
  grantStamps,
  makeCustomer,
  makeHomeExtras,
  makeDeliveryOrder,
  openCart,
  signIn,
  testEnv,
  totp,
} from "./helpers";
import { expectGoodLayout } from "./responsive";

const CUSTOMER_PASSWORD = "motdepasse-resp";

test.describe.configure({ mode: "serial" });
test.use({ reducedMotion: "reduce" });

const PUBLIC_PATHS = [
  "/",
  "/carte",
  "/editions",
  "/cgv",
  "/mentions-legales",
  "/compte/connexion",
  "/compte/inscription",
  "/compte/mot-de-passe",
];

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

const PREVIEW_COLUMNS: Record<number, number> = { 375: 1, 768: 2, 1280: 3 };

async function addOneMargarita(page: Page) {
  await addFromMenu(page, "Margarita");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const orderBar = (page: Page) => page.getByRole("link", { name: /^Commander · 1 article/ });

for (const width of [375, 768]) {
  test.describe(`${width}px action bar`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("the action bar shows the cart and leaves the footer readable", async ({ page }) => {
      await addOneMargarita(page);
      await open(page, "/carte");
      await expect(orderBar(page)).toBeVisible();

      await open(page, "/cgv");
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const lastLine = (await page.getByText(/^© \d{4} O'Frero Pizza · Toulouse$/).boundingBox())!;
      const bar = (await orderBar(page).boundingBox())!;
      expect(lastLine.y + lastLine.height).toBeLessThanOrEqual(bar.y);
    });
  });
}

test.describe("1280px action bar", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("the action bar is hidden on large screens", async ({ page }) => {
    await addOneMargarita(page);
    await open(page, "/carte");
    await expect(orderBar(page)).toBeHidden();
  });
});

for (const width of [375, 768, 1280]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("public pages fit the screen", async ({ page }) => {
      for (const path of PUBLIC_PATHS) {
        await open(page, path);
        await expectGoodLayout(page, { touch: false });
      }
    });

    test(`the menu preview has ${PREVIEW_COLUMNS[width]} columns`, async ({ page }) => {
      await open(page, "/");
      const products = page.getByRole("region", { name: "La carte" }).getByRole("button", { name: /Personnaliser et ajouter$/ });
      await expect(products.first()).toBeVisible();
      const columns = new Set<number>();
      for (const product of await products.all()) columns.add(Math.round((await product.boundingBox())!.x));
      expect(columns.size).toBe(PREVIEW_COLUMNS[width]);
    });

    if (width < 1024) {
      test("public pages and tracking have readable text", async ({ page }) => {
        const { trackingToken } = makeDeliveryOrder("Ysaline");
        for (const path of [...PUBLIC_PATHS, `/suivi/${trackingToken}`]) {
          await open(page, path);
          await expectGoodLayout(page, { touch: true, checks: ["text"] });
        }
      });

      test("public pages have finger-sized targets", async ({ page }) => {
        for (const path of PUBLIC_PATHS) {
          await open(page, path);
          await expectGoodLayout(page, { touch: true });
        }
      });

      test("ordering and account have finger-sized targets", async ({ page }) => {
        await open(page, "/carte");
        await page.getByRole("button", { name: /^Margarita,/ }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await expectGoodLayout(page, { touch: true, scope: "[role=dialog]" });
        await page.getByRole("button", { name: /Ajouter au panier/ }).click();
        await expect(page.getByRole("button", { name: /Ajouté/ })).toBeVisible();
        await openCart(page);
        await expectGoodLayout(page, { touch: true, scope: "[role=dialog]" });

        await open(page, "/commande");
        await expectGoodLayout(page, { touch: true });
        await page.getByRole("radio", { name: "Livraison" }).click();
        await expectGoodLayout(page, { touch: true });
        await page.getByRole("radio", { name: "À emporter" }).click();
        await page.getByRole("button", { name: "19:30", exact: true }).click();
        await page.getByRole("button", { name: "Continuer" }).click();
        await expect(page.getByLabel("Prénom")).toBeVisible();
        await expectGoodLayout(page, { touch: true });

        const email = `compte-${width}@exemple.fr`;
        makeCustomer(email, CUSTOMER_PASSWORD);
        grantStamps(email, 3);
        await signIn(page, email, CUSTOMER_PASSWORD);
        await open(page, "/compte");
        await expectGoodLayout(page, { touch: true });
      });

      test("real-life states have finger-sized targets", async ({ page }) => {
        // What production shows and an empty database does not: past editions, an open poll,
        // a guest's last order, saved addresses and a free pizza.
        makeHomeExtras();
        await addFromMenu(page, "Margarita");
        await checkoutPickupAtCounter(page, { firstName: "Ysaline", email: `invite-${width}@exemple.fr` });
        await open(page, "/");
        await expect(page.getByRole("button", { name: "Oublier ces informations" })).toBeVisible();
        await expectGoodLayout(page, { touch: true });

        const email = `fidele-${width}@exemple.fr`;
        makeCustomer(email, CUSTOMER_PASSWORD);
        grantStamps(email, 10);
        await signIn(page, email, CUSTOMER_PASSWORD);
        await open(page, "/");
        await expect(page.getByRole("button", { name: "Voter" }).first()).toBeVisible();
        await expectGoodLayout(page, { touch: true });

        await open(page, "/compte");
        for (const line1 of ["12 rue des Lois", "3 place du Capitole"]) {
          // Once an address exists, the form folds behind "Ajouter une adresse".
          const add = page.getByRole("button", { name: "Ajouter une adresse" });
          if (await add.isVisible()) await add.click();
          await page.getByLabel("Adresse", { exact: true }).fill(line1);
          await page.getByLabel("Code postal").fill("31000");
          await page.getByRole("button", { name: "Enregistrer" }).click();
          await expect(page.getByText(line1)).toBeVisible();
        }
        await expect(page.getByRole("button", { name: "Par défaut" })).toBeVisible();
        await expectGoodLayout(page, { touch: true });

        await addFromMenu(page, "Margarita");
        await open(page, "/commande");
        await page.getByRole("radio", { name: "Livraison" }).click();
        await expect(page.getByRole("button", { name: "12 rue des Lois" })).toBeVisible();
        await expectGoodLayout(page, { touch: true });
        await page.getByRole("radio", { name: "À emporter" }).click();
        await page.getByRole("button", { name: "19:30", exact: true }).click();
        await page.getByRole("button", { name: "Continuer" }).click();
        await expect(page.getByRole("checkbox", { name: /offerte/i })).toBeVisible();
        await expectGoodLayout(page, { touch: true });
      });
    }
  });
}

const ADMIN_STATIC_PATHS = [
  "/admin",
  "/admin/commandes",
  "/admin/produits",
  "/admin/categories",
  "/admin/choix",
  "/admin/supplements",
  "/admin/horaires",
  "/admin/livraison",
  "/admin/editions",
  "/admin/soirees",
  "/admin/votes",
  "/admin/fidelite",
  "/admin/utilisateurs",
];

/** Signs the seeded admin in; `measureCodeStep` checks the second-factor screen on the way. */
async function signInAdmin(page: Page, { measureCodeStep = false } = {}) {
  await open(page, "/compte/connexion");
  await page.getByLabel("E-mail").fill(testEnv.ADMIN_EMAIL!);
  await page.getByLabel("Mot de passe").fill(testEnv.ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByLabel("Code à 6 chiffres")).toBeVisible();
  if (measureCodeStep) await expectGoodLayout(page, { touch: true });
  await page.getByLabel("Code à 6 chiffres").fill(await totp(readFileSync(ADMIN_TOTP_FILE, "utf8").trim()));
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page).toHaveURL(/\/compte$/);
}

/** Every admin page, with one order, one product and one user page. The admin is signed in. */
async function adminPaths(page: Page): Promise<string[]> {
  const order = makeDeliveryOrder("Wassim");
  const email = `fiche-${test.info().project.name}-${Date.now()}@exemple.fr`;
  makeCustomer(email, CUSTOMER_PASSWORD);
  await open(page, "/admin/produits");
  const product = await page.getByRole("link", { name: /Margarita/ }).first().getAttribute("href");
  await open(page, "/admin/utilisateurs");
  const user = await page.getByRole("link", { name: new RegExp(email.replace(/[.]/g, "\\.")) }).first().getAttribute("href");
  return [...ADMIN_STATIC_PATHS, `/admin/commandes/${order.id}`, product!, user!];
}

test.describe("375px admin", () => {
  test.use({ viewport: { width: 375, height: 900 } });

  test("the admin menu opens on phones", async ({ page }) => {
    await signInAdmin(page, { measureCodeStep: true });
    await open(page, "/admin");
    await page.getByRole("button", { name: "Menu" }).click();
    const menu = page.getByRole("dialog", { name: "Administration" });
    await expect(menu.getByRole("link")).toHaveCount(14);
    await expect(menu.getByRole("link", { name: "Tableau de bord" })).toHaveAttribute("aria-current", "page");
    await menu.getByRole("link", { name: "Produits" }).click();
    await expect(page).toHaveURL(/\/admin\/produits$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("the admin menu closes when the page changes or the screen widens", async ({ page }) => {
    await signInAdmin(page);
    await open(page, "/admin/commandes");
    await open(page, "/admin");
    const button = page.getByRole("button", { name: "Menu" });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    await expect(page.getByRole("dialog", { name: "Administration" })).toBeVisible();
    await expectGoodLayout(page, { touch: true, scope: "[role=dialog]" });

    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/commandes$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goForward();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await button.click();
    await expect(page.getByRole("dialog", { name: "Administration" })).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("admin pages fit the screen", async ({ page }) => {
    await signInAdmin(page);
    for (const path of await adminPaths(page)) {
      await open(page, path);
      await expectGoodLayout(page, { touch: false });
    }
  });

  test("admin pages have finger-sized targets on phones", async ({ page }) => {
    await signInAdmin(page);
    for (const path of await adminPaths(page)) {
      await open(page, path);
      await expectGoodLayout(page, { touch: true });
    }
  });
});

test.describe("1280px admin", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("the admin sidebar stays on large screens", async ({ page }) => {
    await signInAdmin(page);
    await open(page, "/admin");
    await expect(page.getByRole("button", { name: "Menu" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Produits" })).toBeVisible();
  });

  test("admin pages fit the screen", async ({ page }) => {
    await signInAdmin(page);
    for (const path of await adminPaths(page)) {
      await open(page, path);
      await expectGoodLayout(page, { touch: false });
    }
  });
});
