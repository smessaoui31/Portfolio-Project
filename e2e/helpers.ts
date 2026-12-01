import { execFileSync, execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { expect, type Page } from "@playwright/test";
import { config } from "dotenv";

export const testEnv = config({ path: ".env.test", processEnv: {}, quiet: true }).parsed ?? {};

/** Second factor secret of the seeded admin, written by the global setup (e2e/admin-2fa.ts). */
export const ADMIN_TOTP_FILE = "test-results/admin-totp.txt";

/** Last link e-mailed to an address (from the end-to-end outbox). */
export function lastEmailLink(to: string, subjectPart: string): string {
  const lines = readFileSync("test-results/outbox.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as { to: string; subject: string; text: string })
    .filter((m) => m.to === to && m.subject.includes(subjectPart));
  const link = lines.at(-1)?.text.match(/https?:\/\/\S+/)?.[0];
  if (!link) throw new Error(`Aucun e-mail « ${subjectPart} » pour ${to}`);
  return link;
}

/** A fresh mobile number: the end-to-end clock is frozen, so per-phone order limits never expire in a run. */
export function randomPhone(): string {
  const pairs = Array.from({ length: 4 }, () => String(Math.floor(Math.random() * 100)).padStart(2, "0"));
  return `06 ${pairs.join(" ")}`;
}

/** Opens the cart from the header bag (adding a product no longer opens it). */
export async function openCart(page: Page) {
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: /^Panier/ }).click();
  await expect(page.getByRole("dialog", { name: "Ton panier" })).toBeVisible();
}

/** Adds a product from the menu page with its default options, then opens the cart. */
export async function addFromMenu(page: Page, productName: string, quantity = 1) {
  await page.goto("/carte");
  await page.getByRole("button", { name: new RegExp(`^${productName},`) }).click();
  for (let i = 1; i < quantity; i++) await page.getByRole("button", { name: "Ajouter un" }).click();
  await page.getByRole("button", { name: /Ajouter au panier/ }).click();
  await expect(page.getByRole("button", { name: /Ajouté/ })).toBeVisible();
  await openCart(page);
}

/** Step 1 pickup at a given time, step 2 details, pay at pickup, then the tracking page. */
export async function checkoutPickupAtCounter(page: Page, customer: { firstName: string; email: string }, time = "19:30") {
  await page.goto("/commande");
  await page.getByRole("button", { name: time, exact: true }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByLabel("Prénom").fill(customer.firstName);
  await page.getByLabel("Téléphone").fill(randomPhone());
  await page.getByLabel("E-mail").fill(customer.email);
  await page.getByRole("radio", { name: /Payer au retrait/ }).click();
  await page.getByRole("button", { name: /Valider la commande/ }).click();
  await expect(page).toHaveURL(/\/suivi\/[\w-]+\?nouvelle=1/);
}

/** Signs in; for the seeded admin, also gives the code of its authenticator app. */
export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/compte/connexion");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  if (email === testEnv.ADMIN_EMAIL) {
    await page.getByLabel("Code à 6 chiffres").fill(await totp(readFileSync(ADMIN_TOTP_FILE, "utf8").trim()));
    await page.getByRole("button", { name: "Valider" }).click();
  }
  await expect(page).toHaveURL(/\/compte$/);
}

/** Adds stamps to an account in the end-to-end database. */
export function grantStamps(email: string, stamps: number) {
  execSync(`npx tsx --tsconfig tsconfig.json e2e/grant-stamps.ts ${email} ${stamps}`, {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, ...testEnv },
  });
}

/** Creates a verified admin without a second factor in the end-to-end database. */
export function makeAdmin(email: string, password: string) {
  execSync(`npx tsx --tsconfig tsconfig.json e2e/make-admin.ts ${email} ${password}`, {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, ...testEnv },
  });
}

/** Creates a verified customer account in the end-to-end database. */
export function makeCustomer(email: string, password: string) {
  execFileSync("npx", ["tsx", "--tsconfig", "tsconfig.json", "e2e/make-customer.ts", email, password], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, ...testEnv },
  });
}

/** A past edition and an open poll in the end-to-end database, as the home page shows them in production. */
export function makeHomeExtras() {
  execFileSync("npx", ["tsx", "--tsconfig", "tsconfig.json", "e2e/make-home-extras.ts"], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, ...testEnv },
  });
}

/** Current code of an authenticator app holding this Base32 secret. */
export function totp(base32Secret: string): Promise<string> {
  return createOTP(base32.decode(base32Secret.toUpperCase())).totp();
}

/** Runs the recovery script on an account of the end-to-end database, as the server admin would. */
export function resetTwoFactor(email: string) {
  execSync(`npx tsx --tsconfig tsconfig.json scripts/reset-2fa.ts ${email} --yes`, {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, ...testEnv },
  });
}

/** A delivery order paid online, waiting in "À préparer" at 19:45 on the end-to-end day. */
export function makeDeliveryOrder(firstName: string, line2?: string): { id: string; trackingToken: string } {
  const out = execFileSync("npx", ["tsx", "--tsconfig", "tsconfig.json", "e2e/make-delivery-order.ts", firstName, ...(line2 ? [line2] : [])], {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, ...testEnv },
  });
  const lines = out.toString().trim().split("\n");
  return JSON.parse(lines[lines.length - 1]) as { id: string; trackingToken: string };
}
