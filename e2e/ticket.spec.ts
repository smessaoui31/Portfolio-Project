import { devices } from "@playwright/test";
import { expect, test } from "./fixtures";
import { signCourierToken } from "../src/lib/courier-token";
import { checkoutPickupAtCounter, makeDeliveryOrder, openCart, signIn, testEnv } from "./helpers";

test("the ticket shows the logo, the pizzeria name and each change in bold", async ({ page, browser }) => {
  await page.goto("/carte");
  await page.getByRole("button", { name: /^Reine,/ }).click();
  await page.getByRole("radio", { name: "Bien cuite" }).click();
  await page.getByRole("button", { name: /Ajouter au panier/ }).click();
  await expect(page.getByRole("button", { name: /Ajouté/ })).toBeVisible();
  await openCart(page);
  await checkoutPickupAtCounter(page, { firstName: "Lina", email: "lina@exemple.fr" });

  const admin = await browser.newPage();
  await signIn(admin, testEnv.ADMIN_EMAIL!, testEnv.ADMIN_PASSWORD!);
  await admin.goto("/admin/commandes");
  await admin.getByRole("link", { name: /· Lina/ }).click();
  // The orders list also has one "Imprimer le ticket n°…" link per row: wait for the order page.
  await admin.waitForURL(/\/admin\/commandes\/[^/]+$/);
  const ticketPath = await admin.getByRole("link", { name: /^Imprimer le ticket/ }).getAttribute("href");
  await admin.goto(ticketPath!);

  const logo = admin.locator('img[src="/logo-ticket.png"]');
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(admin.getByText("O'Frero Pizza", { exact: true })).toBeVisible();
  await expect(admin.getByText("BIEN CUITE", { exact: true })).toHaveCSS("font-weight", "700");
  // No courier QR code on a pickup ticket.
  await expect(admin.locator("[data-courier-url]")).toHaveCount(0);

  await admin.emulateMedia({ media: "print" });
  await admin.screenshot({ path: test.info().outputPath("ticket.png"), fullPage: true });
  await admin.close();
});

test("the courier scans the delivery ticket, the order leaves and the SMS is ready", async ({ browser, request }) => {
  const { id, trackingToken } = makeDeliveryOrder("Sacha");

  const admin = await browser.newPage();
  await signIn(admin, testEnv.ADMIN_EMAIL!, testEnv.ADMIN_PASSWORD!);
  await admin.goto(`/admin/commandes/${id}/ticket`);
  const qr = admin.locator("[data-courier-url]");
  await expect(qr.locator("svg")).toBeVisible();
  const caption = admin.getByText("Livreur : scanne en partant");
  await expect(caption).toBeVisible();
  // Quiet zone: scanners want about 4 modules (11 px here) of white around the code.
  const code = (await qr.locator("svg").boundingBox())!;
  const above = (await qr.locator("xpath=preceding-sibling::hr[1]").boundingBox())!;
  expect(code.y - (above.y + above.height)).toBeGreaterThanOrEqual(11);
  expect((await caption.boundingBox())!.y - (code.y + code.height)).toBeGreaterThanOrEqual(11);
  const courierUrl = (await qr.getAttribute("data-courier-url"))!;
  expect(courierUrl).toContain(`/livreur/${id}.`);
  await admin.emulateMedia({ media: "print" });
  await admin.screenshot({ path: test.info().outputPath("ticket-livraison.png"), fullPage: true });

  const phoneContext = await browser.newContext({ ...devices["iPhone 13"] });
  const phone = await phoneContext.newPage();
  await phone.goto(new URL(courierUrl).pathname);
  await expect(phone.getByRole("heading", { name: "Sacha" })).toBeVisible();
  await expect(phone.getByText("PAYÉ EN LIGNE")).toBeVisible();
  await expect(phone.getByText("12 rue des Lois")).toBeVisible();
  const depart = phone.getByRole("link", { name: "Je pars, prévenir Sacha" });
  await expect(depart).toHaveAttribute("href", /^sms:0600000000&body=Bonjour%20Sacha/);
  await phone.screenshot({ path: test.info().outputPath("livreur.png"), fullPage: true });

  // The test browser cannot open sms: links; the page still sends the departure.
  await phone.evaluate(() => document.addEventListener("click", (e) => e.preventDefault(), true));
  const departed = phone.waitForResponse((r) => r.url().endsWith("/depart") && r.request().method() === "POST");
  await depart.click();
  expect((await departed).status()).toBe(200);
  await expect(phone.getByText(/^En livraison depuis \d\d:\d\d$/)).toBeVisible();
  await expect(phone.getByRole("link", { name: "Renvoyer le SMS" })).toBeVisible();
  await phoneContext.close();

  await admin.emulateMedia({ media: "screen" });
  await admin.goto(`/admin/commandes/${id}`);
  await expect(admin.getByText("En livraison").first()).toBeVisible();
  await expect(admin.getByText("Livreur (QR)")).toBeVisible();
  const tracking = await (await request.get(`/api/suivi/${trackingToken}`)).json();
  expect(tracking.status).toBe("OUT_FOR_DELIVERY");
  await admin.close();
});

test("the courier button never opens the SMS app without recording the departure", async ({ browser }) => {
  const { id } = makeDeliveryOrder("Elio");
  const path = `/livreur/${signCourierToken(id, testEnv.BETTER_AUTH_SECRET!)}`;

  // Before the page is ready (no script yet), the button opens nothing.
  const coldContext = await browser.newContext({ ...devices["iPhone 13"], javaScriptEnabled: false });
  const cold = await coldContext.newPage();
  await cold.goto(path);
  await expect(cold.getByText("Je pars, prévenir Elio")).toBeVisible();
  expect(await cold.getByText("Je pars, prévenir Elio").getAttribute("href")).toBeNull();
  await coldContext.close();

  // A failed request says so, and the next tap tries again.
  const phoneContext = await browser.newContext({ ...devices["iPhone 13"] });
  const phone = await phoneContext.newPage();
  await phone.goto(path);
  await phone.evaluate(() => document.addEventListener("click", (e) => e.preventDefault(), true));
  await phone.route("**/depart", (route) => route.abort());
  await phone.getByRole("link", { name: "Je pars, prévenir Elio" }).click();
  // Next adds its own route announcer with role="alert": target the message.
  const failure = phone.getByRole("alert").filter({ hasText: "Le départ n'a pas été enregistré" });
  await expect(failure).toHaveText("Le départ n'a pas été enregistré. Appuie à nouveau sur le bouton.");
  await phone.unroute("**/depart");
  await phone.getByRole("link", { name: "Je pars, prévenir Elio" }).click();
  await expect(phone.getByText(/^En livraison depuis \d\d:\d\d$/)).toBeVisible();
  await expect(failure).toHaveCount(0);
  await phoneContext.close();
});
