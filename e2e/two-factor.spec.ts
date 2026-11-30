import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { makeAdmin, resetTwoFactor, signIn, totp } from "./helpers";

const PASSWORD = "motdepasse-admin";

/** A verified admin account without a second factor. */
function newAdmin(): string {
  const email = `admin-${Date.now()}@exemple.fr`;
  makeAdmin(email, PASSWORD);
  return email;
}

/** A fresh admin goes through the security page; returns what the authenticator app and the paper hold. */
async function setUpNewAdmin(page: Page, email = newAdmin()) {
  await signIn(page, email, PASSWORD);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/compte\/securite$/);

  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Continuer" }).click();
  const secret = (await page.getByLabel("Clé de configuration").textContent())!.replace(/\s+/g, "");
  const backupCodes = await page.getByRole("list", { name: "Codes de secours" }).getByRole("listitem").allTextContents();
  expect(backupCodes).toHaveLength(10);
  await page.getByLabel("Code à 6 chiffres").fill(await totp(secret));
  await page.getByRole("button", { name: "Activer" }).click();
  await expect(page.getByText("Double authentification activée")).toBeVisible();
  return { email, secret, backupCodes };
}

async function signOut(page: Page) {
  await page.goto("/compte");
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** Password step only: the code step is left to the test. */
async function enterPassword(page: Page, email: string) {
  await page.goto("/compte/connexion");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

test("a new admin must set up the second factor, then signs in with a code", async ({ page }) => {
  const { email, secret } = await setUpNewAdmin(page);
  await page.goto("/admin/commandes");
  await expect(page).toHaveURL(/\/admin\/commandes$/);

  await signOut(page);
  await enterPassword(page, email);
  await page.getByLabel("Code à 6 chiffres").fill("000000");
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page.getByText("Code incorrect.")).toBeVisible();
  await page.getByLabel("Code à 6 chiffres").fill(await totp(secret));
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page).toHaveURL(/\/compte$/);
});

test("a trusted device is not asked for the code again", async ({ page }) => {
  const { email, secret } = await setUpNewAdmin(page);
  await signOut(page);
  await enterPassword(page, email);
  await page.getByLabel("Code à 6 chiffres").fill(await totp(secret));
  await page.getByLabel("Faire confiance à cet appareil pendant 30 jours").check();
  await page.getByRole("button", { name: "Valider" }).click();
  await expect(page).toHaveURL(/\/compte$/);

  await signOut(page);
  await enterPassword(page, email);
  await expect(page).toHaveURL(/\/compte$/);
  await expect(page.getByLabel("Code à 6 chiffres")).toHaveCount(0);
});

test("a backup code works once", async ({ page }) => {
  const { email, backupCodes } = await setUpNewAdmin(page);
  for (const expected of ["works", "used"] as const) {
    await signOut(page);
    await enterPassword(page, email);
    await page.getByRole("button", { name: "Utiliser un code de secours" }).click();
    await page.getByLabel("Code de secours").fill(backupCodes[0]);
    await page.getByRole("button", { name: "Valider" }).click();
    if (expected === "works") await expect(page).toHaveURL(/\/compte$/);
    else await expect(page.getByText("Code de secours incorrect.")).toBeVisible();
  }
});

test("turning the second factor on signs the account out of its other devices", async ({ page, browser }) => {
  const email = newAdmin();
  const other = await browser.newPage();
  await signIn(other, email, PASSWORD);

  await setUpNewAdmin(page, email);
  await page.goto("/admin/commandes");
  await expect(page).toHaveURL(/\/admin\/commandes$/);

  await other.goto("/compte");
  await expect(other).toHaveURL(/\/compte\/connexion/);
  await other.close();
});

test("the kitchen screen leaves the admin when the account loses access", async ({ page }) => {
  await page.clock.install();
  const { email } = await setUpNewAdmin(page);
  await page.goto("/admin/commandes");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  resetTwoFactor(email); // also signs the account out everywhere
  await page.clock.fastForward(16_000); // the next poll for new orders
  await expect(page.getByRole("heading", { name: "This page could not be found." })).toBeVisible();
});

test("the code step can go back, and starts over after too many wrong codes", async ({ page }) => {
  const { email } = await setUpNewAdmin(page);
  await signOut(page);
  await enterPassword(page, email);
  await page.getByRole("button", { name: "Retour" }).click();
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible();

  await enterPassword(page, email);
  for (let i = 0; i < 6; i++) {
    await page.getByLabel("Code à 6 chiffres").fill("000000");
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/auth/two-factor/verify-totp")),
      page.getByRole("button", { name: "Valider" }).click(),
    ]);
  }
  await expect(page.getByText("Le code a expiré. Reconnecte-toi.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Se connecter" })).toBeVisible();
});
