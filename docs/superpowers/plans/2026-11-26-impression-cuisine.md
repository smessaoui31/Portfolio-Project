# Impression automatique en cuisine : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chaque commande « Reçue » du jour sort une fois, sans clic, sur l'imprimante du poste de cuisine, avec un bouton « Imprimer » pour réimprimer.

**Architecture:** Un champ `Order.printedAt` et une fonction serveur qui réserve atomiquement les commandes à imprimer. Une route admin les expose. Un composant client, allumé seulement sur le poste de cuisine, interroge la route toutes les 15 s et imprime chaque ticket existant (`/admin/commandes/[id]/ticket`) dans un cadre caché.

**Tech Stack:** Next.js 16 (App Router), Prisma 7 / PostgreSQL 17, Vitest 5, React 19.

**Spec:** `docs/superpowers/specs/2026-11-26-impression-cuisine-design.md`

Toutes les commandes se lancent depuis `O-FreroApp/web`. Avant d'écrire du code Next, lire le guide concerné dans `node_modules/next/dist/docs/` (voir `AGENTS.md`). Travail sur la branche `feat/impression-cuisine`.

## Global Constraints

- Une commande est à imprimer si `status = RECEIVED`, `printedAt` vide et `slotAt` dans le jour de Paris courant (`[atParisTime(jour, "00:00"), atParisTime(jour + 1, "00:00"))`).
- Intervalle d'interrogation : 15 secondes.
- Interrupteur éteint par défaut, retenu par appareil dans `localStorage` sous la clé `ofrero-kitchen-printing`.
- Une réimpression ne modifie jamais `printedAt`.
- Route `POST /api/admin/print-queue`, réservée aux admins, 404 sinon (comme `/api/admin/orders/latest`), `Cache-Control: no-store`.
- Textes : « Impression auto », « Ticket sorti », « Ticket en attente », « Imprimer », « Impression en pause ».

## Review Focus

- La page ticket chargée dans le cadre caché contient le layout admin, donc `KitchenPrinter` : à l'intérieur d'un cadre, il ne doit rien faire (sinon impressions en boucle). Vérifié à la Task 3, étape 4.
- Deux onglets du poste de cuisine allumés en même temps : chaque commande ne sort qu'une fois. Test de concurrence de la Task 1.
- Commande payée en ligne : rien tant qu'elle est « Paiement en cours », un ticket dès qu'elle passe « Reçue ». Test de la Task 1.
- Session admin expirée sur le poste de cuisine : la route répond 404, le poste affiche « Impression en pause » au lieu de planter. Vérifié à la Task 3, étape 4.
- Un ticket qui ne se charge pas ne bloque pas les suivants (délai maximal par ticket). Vérifié à la Task 3, étape 4.

---

### Task 1: File d'impression côté serveur

**Files:**
- Modify: `prisma/schema.prisma` (model `Order`)
- Create: `prisma/migrations/<horodatage>_kitchen_printing/migration.sql` (via `npx prisma migrate dev --name kitchen_printing`)
- Create: `src/server/admin/print-queue.ts`
- Test: `src/server/admin/print-queue.test.ts`

**Interfaces:**
- Produces: `claimPrintJobs(now: Date): Promise<string[]>` (identifiants de commande, numéro croissant) ; champ `Order.printedAt: Date | null`.

- [ ] **Step 1: Ajouter `printedAt DateTime?` au modèle `Order`**, avec le commentaire `/// Set when the kitchen station takes the order to print its ticket.`, puis `npx prisma migrate dev --name kitchen_printing` et `npx prisma generate`. Attendu : migration créée, client généré.

- [ ] **Step 2: Écrire les tests qui échouent** dans `print-queue.test.ts` (`beforeEach(resetDb)`, `NOW = new Date("2026-11-19T19:00:00Z")`, fixture `makeOrder`) :

```ts
test("claims today's received orders once, lowest number first", async () => {
  const a = await makeOrder({ slotAt: new Date("2026-11-19T19:30:00Z") });
  const b = await makeOrder({ slotAt: new Date("2026-11-19T18:45:00Z") });
  expect(await claimPrintJobs(NOW)).toEqual([a.id, b.id]);
  expect(await claimPrintJobs(NOW)).toEqual([]);
  expect((await prisma.order.findUniqueOrThrow({ where: { id: a.id } })).printedAt).toEqual(NOW);
});

test("leaves other statuses, other Paris days and printed orders alone", async () => {
  for (const status of ["PENDING_PAYMENT", "IN_OVEN", "CANCELLED", "FAILED"] as const) await makeOrder({ status });
  await makeOrder({ slotAt: new Date("2026-11-18T19:00:00Z") }); // hier
  await makeOrder({ slotAt: new Date("2026-11-19T23:30:00Z") }); // 00:30 le 20 à Paris
  await prisma.order.update({ where: { id: (await makeOrder()).id }, data: { printedAt: NOW } });
  const lateTonight = await makeOrder({ slotAt: new Date("2026-11-19T22:30:00Z") }); // 23:30 à Paris
  expect(await claimPrintJobs(NOW)).toEqual([lateTonight.id]);
});

test("an online order prints once its payment is confirmed", async () => {
  const order = await makeOrder({ status: "PENDING_PAYMENT", paymentMethod: "ONLINE" });
  expect(await claimPrintJobs(NOW)).toEqual([]);
  await prisma.order.update({ where: { id: order.id }, data: { status: "RECEIVED" } });
  expect(await claimPrintJobs(NOW)).toEqual([order.id]);
});

test("two simultaneous claims never get the same order", async () => {
  for (let i = 0; i < 5; i++) await makeOrder();
  const [first, second] = await Promise.all([claimPrintJobs(NOW), claimPrintJobs(NOW)]);
  expect([...first, ...second].sort()).toHaveLength(5);
  expect(new Set([...first, ...second]).size).toBe(5);
});
```

- [ ] **Step 3: Lancer** `npx vitest run src/server/admin/print-queue.test.ts`. Attendu : échec, module `./print-queue` introuvable.

- [ ] **Step 4: Implémenter `claimPrintJobs(now: Date): Promise<string[]>`** dans `src/server/admin/print-queue.ts` : une seule requête `prisma.$queryRaw` `UPDATE "Order" SET "printedAt" = now WHERE status = 'RECEIVED' AND "printedAt" IS NULL AND "slotAt" >= from AND "slotAt" < to RETURNING id, number`, bornes calculées avec `parisDateKey`, `atParisTime` et `addDaysToKey` de `@/lib/time`, résultat trié par `number`. Une seule instruction suffit : sous READ COMMITTED, une mise à jour concurrente revérifie `"printedAt" IS NULL` et saute la ligne déjà prise.

- [ ] **Step 5: Lancer** `npx vitest run src/server/admin/print-queue.test.ts`. Attendu : 4 tests passent.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/server/admin/print-queue.ts src/server/admin/print-queue.test.ts
git commit -m "feat(admin): kitchen print queue with atomic claim"
```

### Task 2: Route admin, état « Ticket sorti » et bouton « Imprimer » dans la liste

**Files:**
- Create: `src/app/api/admin/print-queue/route.ts`
- Test: `src/app/api/admin/print-queue/route.test.ts`
- Modify: `src/server/admin/orders.ts` (`AdminOrderRow`, `listOrders`)
- Modify: `src/server/admin/orders.test.ts`
- Modify: `src/app/admin/commandes/page.tsx`

**Interfaces:**
- Consumes: `claimPrintJobs(now: Date): Promise<string[]>` (Task 1).
- Produces: `POST /api/admin/print-queue` → `200 { orderIds: string[] }` pour un admin, `404` sinon ; `AdminOrderRow.printedAt: Date | null`.

- [ ] **Step 1: Écrire les tests qui échouent.** Dans `route.test.ts`, mocker `@/lib/auth` (`auth.api.getSession`) et `@/lib/clock` (`now` renvoie `2026-11-19T19:00:00Z`) :

```ts
test("refuses anyone who is not an admin with a 404", async () => {
  session = { user: { role: "USER" } };
  expect((await POST(new Request("http://localhost/api/admin/print-queue", { method: "POST" }))).status).toBe(404);
  session = null;
  expect((await POST(new Request("http://localhost/api/admin/print-queue", { method: "POST" }))).status).toBe(404);
});

test("gives an admin the orders to print, once", async () => {
  session = { user: { role: "ADMIN" } };
  const order = await makeOrder({ slotAt: new Date("2026-11-19T19:30:00Z") });
  const res = await POST(new Request("http://localhost/api/admin/print-queue", { method: "POST" }));
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  expect(await res.json()).toEqual({ orderIds: [order.id] });
  expect(await (await POST(new Request("http://localhost/api/admin/print-queue", { method: "POST" }))).json()).toEqual({ orderIds: [] });
});
```

Dans `orders.test.ts` :

```ts
test("listOrders tells whether the ticket was printed", async () => {
  const printed = await makeOrder();
  await prisma.order.update({ where: { id: printed.id }, data: { printedAt: NOW } });
  const waiting = await makeOrder();
  const rows = await listOrders({ date: "2026-11-19" });
  expect(rows.find((r) => r.id === printed.id)?.printedAt).toEqual(NOW);
  expect(rows.find((r) => r.id === waiting.id)?.printedAt).toBeNull();
});
```

- [ ] **Step 2: Lancer** `npx vitest run src/app/api/admin/print-queue src/server/admin/orders.test.ts`. Attendu : échec (module de route introuvable, `printedAt` absent).

- [ ] **Step 3: Implémenter** `export async function POST(request: Request): Promise<Response>` dans `route.ts`, sur le modèle de `src/app/api/admin/orders/latest/route.ts`, avec `now()` de `@/lib/clock` ; puis ajouter `printedAt` à `AdminOrderRow` et au `map` de `listOrders`.

- [ ] **Step 4: Lancer** la même commande. Attendu : tous les tests passent.

- [ ] **Step 5: Modifier la liste** `src/app/admin/commandes/page.tsx` : le `<li>` devient une ligne flex qui contient le `Link` existant (en `flex-1`) puis un lien « Imprimer » vers `/admin/commandes/${o.id}/ticket` en `target="_blank"` (pas de lien dans un lien). Pour une commande `RECEIVED`, afficher sous le nom « Ticket sorti » (`text-ok`) si `printedAt`, sinon « Ticket en attente » (`text-muted`).

- [ ] **Step 6: Vérifier** `npm run typecheck` et `npm run lint` sans erreur, puis la liste dans le navigateur : les deux mentions et le bouton « Imprimer » qui ouvre le ticket.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/admin/print-queue src/server/admin/orders.ts src/server/admin/orders.test.ts src/app/admin/commandes/page.tsx
git commit -m "feat(admin): print queue route and ticket state in the orders list"
```

### Task 3: Poste de cuisine qui imprime tout seul

**Files:**
- Modify: `src/lib/device-storage.ts`
- Create: `src/components/admin/KitchenPrinter.tsx`
- Modify: `src/app/admin/layout.tsx` (header, à côté de `NewOrderAlert`)
- Modify: `README.md` (section « Impression en cuisine »)

**Interfaces:**
- Consumes: `POST /api/admin/print-queue` (Task 2).
- Produces: `readKitchenPrinting(): boolean`, `saveKitchenPrinting(on: boolean): void` ; composant `KitchenPrinter` sans props.

- [ ] **Step 1: Ajouter `readKitchenPrinting` et `saveKitchenPrinting`** à `device-storage.ts` avec les helpers `read`/`write` existants et la clé `ofrero-kitchen-printing` ; `readKitchenPrinting()` renvoie `false` si rien n'est enregistré.

- [ ] **Step 2: Écrire `KitchenPrinter`** (`"use client"`) :
  - bouton « Impression auto » avec `aria-pressed`, même style que « Activer le son » de `NewOrderAlert` ; état lu au montage avec `readKitchenPrinting()` ;
  - ne fait rien (rend `null`) quand `window.self !== window.top` ;
  - allumé : interroge la route dès l'allumage puis toutes les 15 s ; réponse non OK → libellé « Impression en pause » jusqu'à la prochaine réponse OK ;
  - imprime les identifiants un par un : un `<iframe>` ajouté à `document.body` (`position:fixed; right:0; bottom:0; width:0; height:0; border:0`, jamais `display:none`) chargé sur `/admin/commandes/${id}/ticket` ; il passe au suivant sur l'événement `afterprint` de `iframe.contentWindow`, ou au bout de 30 s, puis retire le cadre ; une nouvelle interrogation n'est pas lancée tant que la file locale n'est pas vide.

- [ ] **Step 3: Monter `<KitchenPrinter />`** dans le header de `src/app/admin/layout.tsx`, à gauche de `<NewOrderAlert />`.

- [ ] **Step 4: Vérifier dans le navigateur** (serveur de dev, admin connecté) :
  - interrupteur éteint : passer une commande à emporter payée au retrait, rien n'est réservé (`printedAt` reste vide en base) ;
  - interrupteur allumé : dans les 15 s, un cadre ticket est créé, la commande passe « Ticket sorti » dans la liste, et le cadre ne contient aucun bouton « Impression auto » ni nouvelle requête vers la file (onglet réseau) ;
  - déconnexion de l'admin dans un autre onglet : le poste affiche « Impression en pause » sans erreur dans la console ;
  - `npm test`, `npm run typecheck` et `npm run lint` passent.

- [ ] **Step 5: Documenter dans le README** une section « Impression en cuisine » : imprimante réseau définie comme imprimante par défaut de l'ordinateur ; raccourci Chrome avec `--kiosk-printing` ouvert sur `https://<domaine>/admin/commandes` (exemple Windows : `"C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing https://<domaine>/admin/commandes`) ; allumer « Impression auto » et « Activer le son » sur ce poste seulement ; un ticket raté se ressort avec « Imprimer ».

- [ ] **Step 6: Commit**

```bash
git add src/lib/device-storage.ts src/components/admin/KitchenPrinter.tsx src/app/admin/layout.tsx ../../README.md
git commit -m "feat(admin): kitchen station prints new orders automatically"
```
