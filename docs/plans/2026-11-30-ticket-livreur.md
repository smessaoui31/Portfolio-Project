# Ticket plus lisible et QR code du livreur : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un ticket avec logo et modifications en gras ; sur les livraisons, un QR code qui ouvre sur le téléphone du livreur une page sans connexion dont le bouton passe la commande « En livraison » et ouvre l'appli SMS avec le message au client.

**Architecture:** Un jeton signé (HMAC de l'id de commande) sert de lien secret du livreur, sans migration. Une page publique `/livreur/[token]` affiche la commande et un lien `sms:` ; au même appui, une route `POST /api/livreur/[token]/depart` appelle `startDelivery`. Le ticket imprime le QR code de ce lien avec `react-qr-code`.

**Tech Stack:** Next.js 16 (App Router), React 19, Prisma 7 / PostgreSQL, Vitest (unit, integration), Playwright, `react-qr-code` 2.2.0 (déjà installé).

**Spec:** `docs/specs/2026-11-30-ticket-livreur-design.md`

Branche `ticket-livraison`, worktree `.worktrees/ticket-livraison`, créé depuis `main`. Commandes lancées depuis ce dossier, avec `export PATH=/Users/sofian/.local/node/bin:$PATH`. Avant d'écrire du code Next, lire le guide concerné dans `node_modules/next/dist/docs/` (voir `AGENTS.md`). Aucun commit ni push sans l'accord de Sofian : les étapes « Commit » de ce plan se limitent à proposer le commit.

## Global Constraints

- Jeton du livreur : `<orderId>.<signature>`, signature = HMAC-SHA256 de `courier:<orderId>` avec `BETTER_AUTH_SECRET`, encodée en base64url, tronquée à 32 caractères. Vérification avec `timingSafeEqual`.
- URL du QR : `${BETTER_AUTH_URL sans / final}/livreur/<jeton>`.
- Auteur de la ligne d'historique : `Livreur (QR)`.
- Départ possible depuis `RECEIVED` ou `IN_OVEN`, commandes `DELIVERY` seulement. `OUT_FOR_DELIVERY` : succès sans rien changer.
- Numéro affiché partout : `n°` + numéro sur 4 chiffres (`String(n).padStart(4, "0")`).
- Texte du SMS, exact : `Bonjour <prénom>, c'est O'Frero Pizza. Ton livreur vient de partir avec ta commande n°<0001>, il arrive vers <HH:MM>. Suis-la ici : <lien de suivi>` (heure de Paris, `formatParisTime`, lien `trackingUrl`).
- Lien SMS : `sms:<téléphone>&body=<texte encodé>` sur iPhone et iPad, `sms:<téléphone>?body=<texte encodé>` ailleurs ; texte encodé avec `encodeURIComponent`, téléphone tel qu'enregistré.
- Textes de la page : bouton « Je pars, prévenir <prénom> » ; sous le bouton « Ton appli SMS s'ouvre avec le message prêt. Tu n'as plus qu'à envoyer. » ; après départ « En livraison depuis HH:MM » et bouton « Renvoyer le SMS » ; paiement « À ENCAISSER <montant> » ou « PAYÉ EN LIGNE » ; autres états « État : <STATUS_LABELS> » sans bouton.
- Ticket : sous le QR, « Livreur : scanne en partant ». QR de 113 px (environ 30 mm), niveau `M`, seulement si `mode === "DELIVERY"`.
- `/livreur/:path*` reçoit `Referrer-Policy: no-referrer` (comme `/suivi`) et la page est `robots: { index: false, follow: false }`.
- Interface en français, tutoiement, aucun emoji.

## Review Focus

- Le client scanne son propre lien de suivi ou bricole l'URL : un `trackingToken` ou un jeton modifié ne donne rien (404). Test à la Task 2.
- Commande annulée après l'impression, le livreur scanne quand même : la page affiche « État : Annulée » sans bouton, la route répond 409. Tests aux Tasks 3 et 4.
- Téléphone au format `+33…` et prénom contenant `&` : le lien `sms:` garde le `+` et encode le `&` du texte. Test à la Task 2.
- Créneau en UTC : le SMS donne l'heure de Paris (18:30Z → 19:30). Test à la Task 2.
- Adresse sans complément : pas de ligne vide sur la page. Test à la Task 3.

---

### Task 1 (faite) : ticket avec logo et modifications en gras

Déjà fait sur la branche, sans commit : `public/logo-ticket.png` (logo noir, 640 px), `src/app/admin/commandes/[id]/ticket/page.tsx` (logo, `SITE.name`, nom d'article en `text-[14px] font-extrabold`, cuisson, choix et suppléments en `pl-3 font-bold`), `src/components/admin/AutoPrint.tsx` (imprime 300 ms après l'événement `load`), `e2e/ticket.spec.ts` (test « the ticket shows the logo, the pizzeria name and each change in bold », vert).

- [x] Ticket, logo et `AutoPrint`
- [x] Test de bout en bout du ticket à emporter

### Task 2 : jeton et SMS du livreur (fonctions pures)

**Files:**
- Create: `src/lib/courier-token.ts`, `src/lib/courier-token.test.ts`
- Create: `src/domain/courier.ts`, `src/domain/courier.test.ts`

**Interfaces:**
- Produces: `signCourierToken(orderId: string, secret: string): string` ; `verifyCourierToken(token: string, secret: string): string | null` (renvoie l'orderId) ; `courierSmsText(o: { firstName: string; number: number; slotTime: string; trackingUrl: string }): string` ; `smsHref(phone: string, body: string, ios: boolean): string` ; `isIos(userAgent: string, maxTouchPoints: number): boolean`.

- [ ] **Step 1: Écrire les tests qui échouent**

`src/lib/courier-token.test.ts` :
```ts
const SECRET = "s".repeat(32);
test("a signed token gives its order back", () => {
  const token = signCourierToken("cmorder1", SECRET);
  expect(token).toMatch(/^cmorder1\.[\w-]{32}$/);
  expect(verifyCourierToken(token, SECRET)).toBe("cmorder1");
});
test("a forged, foreign or tracking token gives nothing", () => {
  const token = signCourierToken("cmorder1", SECRET);
  expect(verifyCourierToken(token.replace("cmorder1", "cmorder2"), SECRET)).toBeNull();
  expect(verifyCourierToken(`${token.slice(0, -1)}A`, SECRET)).toBeNull();
  expect(verifyCourierToken(token, "t".repeat(32))).toBeNull();
  expect(verifyCourierToken("k3J9xQ2mPq8vT1aYzR5bN7cW4eF6gH0j", SECRET)).toBeNull();
  expect(verifyCourierToken("", SECRET)).toBeNull();
});
```
Le dernier cas avant la chaîne vide a la forme d'un `trackingToken` (base64url, sans point).

`src/domain/courier.test.ts` :
```ts
test("the SMS gives the first name, the number, the Paris time and the tracking link", () => {
  expect(courierSmsText({ firstName: "Léa", number: 1, slotTime: formatParisTime(new Date("2026-11-19T18:30:00Z")), trackingUrl: "https://ofrero.fr/suivi/abc" }))
    .toBe("Bonjour Léa, c'est O'Frero Pizza. Ton livreur vient de partir avec ta commande n°0001, il arrive vers 19:30. Suis-la ici : https://ofrero.fr/suivi/abc");
});
test("the SMS link uses &body= on iOS and ?body= elsewhere, keeps the + and encodes the text", () => {
  expect(smsHref("+33612345678", "Zoé & Max", true)).toBe("sms:+33612345678&body=Zo%C3%A9%20%26%20Max");
  expect(smsHref("0612345678", "Salut", false)).toBe("sms:0612345678?body=Salut");
});
test("iPhone and iPad (desktop mode) count as iOS, Android does not", () => {
  expect(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe(true);
  expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
  expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
  expect(isIos("Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5)).toBe(false);
});
```

- [ ] **Step 2: Vérifier qu'ils échouent**

Run: `npx vitest run --project unit src/lib/courier-token.test.ts src/domain/courier.test.ts`
Expected: FAIL, modules introuvables.

- [ ] **Step 3: Implémenter**

`courier-token.ts` : `createHmac` et `timingSafeEqual` de `node:crypto`, découpe sur le dernier `.`, longueurs comparées avant `timingSafeEqual`. `courier.ts` : `SITE.name` pour « O'Frero Pizza », `isIos` = `/iPad|iPhone|iPod/` ou (`Macintosh` et `maxTouchPoints > 1`).

- [ ] **Step 4: Vérifier qu'ils passent**

Run: même commande. Expected: PASS (5 tests).

- [ ] **Step 5: Commit (proposé)** `feat(courier): signed courier link and SMS text`

### Task 3 : départ en livraison et vue du livreur (serveur)

**Files:**
- Modify: `src/server/lifecycle.ts` (ajout de `startDelivery`)
- Create: `src/server/courier.ts`, `src/server/courier.test.ts`

**Interfaces:**
- Consumes: Task 2 (`signCourierToken`, `verifyCourierToken`, `courierSmsText`), `trackingUrl` de `src/server/notifications.ts`, `formatParisTime`.
- Produces:
  - `startDelivery(orderId: string, actor: string): Promise<{ ok: true; alreadyOut: boolean } | { ok: false; error: "NOT_FOUND" | "INVALID_TRANSITION" }>` dans `lifecycle.ts`.
  - Dans `src/server/courier.ts` : `COURIER_ACTOR = "Livreur (QR)"` ; `courierUrl(orderId: string): string` ; `courierOrderId(token: string): string | null` ; `getCourierView(token: string): Promise<CourierView | null>` avec
    ```ts
    export interface CourierView {
      number: number; status: OrderStatus; slotAt: string; firstName: string; phone: string;
      addressLines: string[]; totalCents: number; toCollect: boolean;
      /** Date ISO de la ligne d'historique OUT_FOR_DELIVERY la plus récente, sinon null. */
      departedAt: string | null;
      smsBody: string;
    }
    ```
    `null` si le jeton est faux, la commande absente ou à emporter. `toCollect` = `paymentMethod === "AT_PICKUP"`. `addressLines` = `[addressLine1, addressLine2 s'il existe, "<postalCode> <city>"]`.

- [ ] **Step 1: Écrire les tests qui échouent** (`src/server/courier.test.ts`, `resetDb()` en `beforeEach`, commandes via `makeOrder({ mode: "DELIVERY", status })` puis `prisma.order.update` pour l'adresse)

```ts
test("a delivery leaves from RECEIVED or IN_OVEN and logs the courier", ...)
  // pour chaque statut : startDelivery(id, COURIER_ACTOR) -> { ok: true, alreadyOut: false }, status OUT_FOR_DELIVERY,
  // une ligne { status: "OUT_FOR_DELIVERY", createdBy: "Livreur (QR)" }
test("leaving twice changes nothing the second time", ...)
  // second appel -> { ok: true, alreadyOut: true }, toujours une seule ligne OUT_FOR_DELIVERY
test("pickup, completed, cancelled and unpaid orders cannot leave", ...)
  // PICKUP/RECEIVED, DELIVERY/COMPLETED, DELIVERY/CANCELLED, DELIVERY/PENDING_PAYMENT -> { ok: false, error: "INVALID_TRANSITION" }, statut inchangé
test("an unknown order is not found", ...)  // { ok: false, error: "NOT_FOUND" }
test("the courier view shows the address without an empty line, the amount and the SMS", ...)
  // addressLine1 "12 rue des Lois", addressLine2 null, postalCode "31100", city "Toulouse"
  // -> addressLines ["12 rue des Lois", "31100 Toulouse"], toCollect false pour ONLINE, departedAt null,
  //    smsBody contient "il arrive vers 20:00" (slotAt 2026-11-19T19:00:00Z) et trackingUrl(order.trackingToken)
test("the courier view gives the departure time once out, and the cancelled state", ...)
  // après startDelivery : departedAt non null ; une commande CANCELLED garde une vue avec status "CANCELLED"
test("no view for a forged token or a pickup order", ...)
  // getCourierView("x.y") -> null ; getCourierView(token d'une commande PICKUP) -> null
test("the QR link points to the courier page of the site", ...)
  // courierUrl(id) === `${env.BETTER_AUTH_URL.replace(/\/$/, "")}/livreur/${signCourierToken(id, env.BETTER_AUTH_SECRET)}`
```

- [ ] **Step 2: Vérifier qu'ils échouent** — Run: `npx vitest run --project integration src/server/courier.test.ts` — Expected: FAIL, exports manquants.

- [ ] **Step 3: Implémenter `startDelivery`** : lecture `{ status, mode }`, garde `mode === "DELIVERY"`, `OUT_FOR_DELIVERY` → `alreadyOut: true`, sinon transaction `updateMany({ where: { id, status: courant } })` + `orderLog.create` ; `count === 0` → `INVALID_TRANSITION`.

- [ ] **Step 4: Implémenter `src/server/courier.ts`** (vue : `include: { logs: { where: { status: "OUT_FOR_DELIVERY" }, orderBy: { createdAt: "desc" }, take: 1 } }`).

- [ ] **Step 5: Vérifier qu'ils passent** — même commande, puis `npx vitest run --project integration src/server/lifecycle.test.ts` pour la non-régression. Expected: PASS.

- [ ] **Step 6: Commit (proposé)** `feat(courier): start a delivery from the courier link`

### Task 4 : route de départ

**Files:**
- Create: `src/app/api/livreur/[token]/depart/route.ts`, `src/app/api/livreur/[token]/depart/route.test.ts`

**Interfaces:**
- Consumes: `courierOrderId`, `COURIER_ACTOR` (Task 3), `startDelivery`.
- Produces: `POST(_request: Request, ctx: RouteContext<"/api/livreur/[token]/depart">): Promise<Response>` ; 200 `{ ok: true }`, 404 `{ error: "Commande introuvable" }` (jeton faux ou commande absente), 409 `{ error: "Cette commande ne peut pas partir en livraison" }` ; toujours `Cache-Control: no-store`.

- [ ] **Step 1: Tests qui échouent** (appel `POST(new Request(url, { method: "POST" }), { params: Promise.resolve({ token }) })`)

```ts
test("a forged token gets a 404", ...)            // status 404, Cache-Control no-store
test("a valid token sends the order out", ...)     // 200 { ok: true }, statut OUT_FOR_DELIVERY, createdBy "Livreur (QR)"
test("a cancelled order gets a 409", ...)          // DELIVERY/CANCELLED -> 409, statut inchangé
```

- [ ] **Step 2: Échec attendu** — Run: `npx vitest run --project integration "src/app/api/livreur"` — Expected: FAIL.
- [ ] **Step 3: Implémenter la route.**
- [ ] **Step 4: Succès attendu** — même commande — PASS (3 tests).
- [ ] **Step 5: Commit (proposé)** `feat(courier): departure route`

### Task 5 : page du livreur

**Files:**
- Create: `src/app/livreur/[token]/page.tsx` (composant serveur, hors des groupes `(site)` et `admin`, donc sans en-tête du site)
- Create: `src/components/courier/DepartLink.tsx` (`"use client"`)
- Modify: `src/lib/security-headers.ts` (entrée `{ source: "/livreur/:path*", headers: TRACKING_HEADERS }` après `/suivi`), `src/lib/security-headers.test.ts`

**Interfaces:**
- Consumes: `getCourierView` (Task 3), `smsHref`, `isIos` (Task 2), `STATUS_LABELS`, `formatEuros`, `formatParisTime`.
- Produces: `DepartLink({ token, phone, body, firstName, departed }: { token: string; phone: string; body: string; firstName: string; departed: boolean })`.

- [ ] **Step 1: Test qui échoue** dans `security-headers.test.ts` : `test("the courier page never sends its secret link to other sites", ...)` — l'entrée `/livreur/:path*` existe et vaut `TRACKING_HEADERS`.
- [ ] **Step 2: Échec attendu** — Run: `npx vitest run --project unit src/lib/security-headers.test.ts` — FAIL.
- [ ] **Step 3: Ajouter l'entrée d'en-têtes** — même commande — PASS.
- [ ] **Step 4: Page** : `await connection()`, `getCourierView(token)` sinon `notFound()`, `metadata` `noindex`. Contenu dans l'ordre : logo blanc du site (`next/image`, `/logo.png`, `width={102} height={72}`, comme `src/components/site/Header.tsx`), `Livraison n°0001 · prévue HH:MM`, prénom en grand, téléphone en lien `tel:`, `addressLines`, bandeau paiement, puis selon le statut : `DepartLink` (`RECEIVED`, `IN_OVEN`), « En livraison depuis HH:MM » + `DepartLink departed` (`OUT_FOR_DELIVERY`), sinon « État : <label> ». Mise en page mobile, gros bouton pleine largeur.
- [ ] **Step 5: `DepartLink`** : `ios` par `useSyncExternalStore` (serveur : `false`), `<a href={smsHref(phone, body, ios)}>` ; au clic, si `!departed`, `fetch(\`/api/livreur/${token}/depart\`, { method: "POST", keepalive: true })` puis `router.refresh()`, sans `preventDefault`. Libellé selon `departed`, note sous le bouton seulement avant départ.
- [ ] **Step 6: Vérifications** — Run: `npm run typecheck && npx eslint src/app/livreur src/components/courier` — Expected: aucune erreur. Le parcours est testé de bout en bout à la Task 6.
- [ ] **Step 7: Commit (proposé)** `feat(courier): courier page with the SMS button`

### Task 6 : QR code sur le ticket et parcours complet

**Files:**
- Modify: `src/app/admin/commandes/[id]/ticket/page.tsx`
- Create: `e2e/make-delivery-order.ts`
- Modify: `e2e/helpers.ts` (ajout de `makeDeliveryOrder`), `e2e/ticket.spec.ts`

**Interfaces:**
- Consumes: `courierUrl` (Task 3), page et route (Tasks 4, 5).
- Produces: `makeDeliveryOrder(firstName: string): { id: string; trackingToken: string }` dans `e2e/helpers.ts`, qui lance `npx tsx --tsconfig tsconfig.json e2e/make-delivery-order.ts <prénom>` comme `grantStamps` et lit le JSON écrit sur stdout. Le script refuse une base sans `_test`, crée une commande `DELIVERY`, `RECEIVED`, `paymentMethod: "ONLINE"`, téléphone `0612345678`, adresse `12 rue des Lois` / `31100` / `Toulouse`, `slotAt` `2026-11-19T19:00:00Z`, un article copié du premier produit pizza de la base.

- [ ] **Step 1: Tests qui échouent** dans `e2e/ticket.spec.ts`
  - Dans le test existant (commande à emporter) : `await expect(admin.locator("[data-courier-url]")).toHaveCount(0)`.
  - Nouveau `test("the courier scans the delivery ticket, the order leaves and the SMS is ready", ...)` :
    1. `makeDeliveryOrder("Lou")`, admin connecté, `goto(/admin/commandes/${id}/ticket)` ; `[data-courier-url] svg` visible ; texte « Livreur : scanne en partant » ; URL lue dans `data-courier-url`, qui contient `/livreur/${id}.`.
    2. Nouveau contexte `browser.newContext({ ...devices["iPhone 13"] })`, `goto` du chemin de cette URL ; visibles : « Lou », « PAYÉ EN LIGNE », « 12 rue des Lois » ; lien `Je pars, prévenir Lou` avec un `href` qui commence par `sms:0612345678&body=Bonjour%20Lou`.
    3. Avant le clic, `document.addEventListener("click", (e) => e.preventDefault(), true)` (le navigateur de test ne sait pas ouvrir `sms:`), puis clic et `waitForResponse` sur `/depart` avec un statut 200 ; ensuite « En livraison depuis » et le lien « Renvoyer le SMS » visibles.
    4. Admin : `goto(/admin/commandes/${id})`, « En livraison » et « Livreur (QR) » visibles ; `request.get(/api/suivi/${trackingToken})` donne `status: "OUT_FOR_DELIVERY"`.
- [ ] **Step 2: Échec attendu** — Run: `npx playwright test e2e/ticket.spec.ts` (vérifier avant que le port 3100 est libre : `nc -z localhost 3100` ne doit rien trouver) — Expected: FAIL sur `[data-courier-url]`.
- [ ] **Step 3: QR sur le ticket** : pour `DELIVERY` seulement, après le bloc paiement et son `<hr>`, un `div` centré `data-courier-url={url}` contenant `<QRCode value={url} size={113} level="M" />` (import par défaut de `react-qr-code`) et `<p className="mt-1 font-bold">Livreur : scanne en partant</p>`, puis un `<hr>`. Si `react-qr-code` refuse de s'afficher dans un composant serveur, l'envelopper dans un petit composant `"use client"` dans `src/components/admin/`.
- [ ] **Step 4: Succès attendu** — même commande — PASS (2 tests).
- [ ] **Step 5: Commit (proposé)** `feat(courier): QR code on delivery tickets`

### Task 7 : vérification complète et essai sur téléphone

- [ ] **Step 1** — Run: `npm run typecheck && npm run lint && npm run test` — Expected: aucune erreur, unit et integration au vert.
- [ ] **Step 2** — Run: `npx playwright test` (port 3100 libre, base `ofrero_test`) — Expected: toute la suite au vert.
- [ ] **Step 3: Essai réel avec Sofian** : `npm run build`, puis `BETTER_AUTH_URL=http://<IP Wi-Fi du Mac>:3003 npm run start -- -p 3003 -H 0.0.0.0`, admin ouvert sur `http://<IP>:3003` (pas `localhost`, pour que la connexion et le QR utilisent la même adresse). Imprimer le ticket d'une commande en livraison, scanner avec un iPhone puis un Android : la page s'ouvre, le bouton ouvre l'appli SMS avec le texte, la commande passe « En livraison » dans l'admin. Noter toute différence (corps du SMS vide, mauvais séparateur) et corriger `smsHref` avec son test.
- [ ] **Step 4** : demander à Sofian l'accord pour commiter la branche, puis pour la fusion dans `main`.
