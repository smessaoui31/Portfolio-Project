import { expect, test } from "./fixtures";
import { addFromMenu, checkoutPickupAtCounter, signIn, testEnv } from "./helpers";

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

test("only the ticket page can be framed, and only by the site itself", async ({ page, browser }) => {
  await addFromMenu(page, "Margarita");
  await checkoutPickupAtCounter(page, { firstName: "Iris", email: "iris@exemple.fr" });

  const admin = await browser.newPage();
  const scriptViolations: string[] = [];
  admin.on("console", (m) => {
    const text = m.text();
    // Refusing to frame the orders list is expected; a refused script is not.
    if (m.type() === "error" && text.includes("Content Security Policy") && !text.includes("frame-ancestors")) scriptViolations.push(text);
  });
  await signIn(admin, testEnv.ADMIN_EMAIL!, testEnv.ADMIN_PASSWORD!);
  await admin.goto("/admin/commandes");
  const ticketPath = await admin.getByRole("link", { name: /^Imprimer le ticket/ }).first().getAttribute("href");

  /** Path the frame ended up showing, or "blocked" when the browser refused to frame the page. */
  const framed = (src: string) =>
    admin.evaluate(
      (url) =>
        new Promise<string>((resolve) => {
          const frame = document.createElement("iframe");
          frame.addEventListener("load", () => {
            let path = "blocked";
            try {
              path = frame.contentDocument?.location.pathname ?? "blocked";
            } catch {
              // A refused frame shows a browser error page from another origin.
            }
            frame.remove();
            resolve(path);
          });
          frame.src = url;
          document.body.appendChild(frame);
        }),
      src,
    );

  expect(await framed(ticketPath!)).toBe(ticketPath);
  expect(await framed("/admin/commandes")).toBe("blocked");
  expect(scriptViolations).toEqual([]);
  await admin.close();
});
