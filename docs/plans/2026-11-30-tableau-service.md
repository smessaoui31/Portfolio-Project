# Tableau de service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En haut de `/admin`, un tableau de service en quatre colonnes (À préparer, Au four, Prêtes, En livraison). Chaque carte montre le contenu de la commande et fait passer à l'étape suivante en une touche.

**Architecture :**
- Les règles d'affichage sont des fonctions pures, dans `src/domain/service-board.ts`.
- Les données viennent d'une seule requête, `listServiceBoard`, dans `src/server/admin/orders.ts`. La page serveur `/admin` les passe à des composants client (`ServiceBoard`, `BoardCard`).
- Les actions réutilisent `advanceOrderAction`. La mise à jour passe par `router.refresh()` : celui de l'alerte existante, plus un toutes les 30 s.

**Tech Stack :** Next.js 16, React 19, Prisma 7, Motion 14 (`motion/react`), Tailwind 4, Vitest, Playwright.

**Spec :** `docs/specs/2026-11-30-tableau-service-design.md`

**Commandes :**
- Depuis `/Users/sofian/Documents/GitHub/Portfolio-Project/.worktrees/tableau-service` (branche `tableau-service`), avec `export PATH=/Users/sofian/.local/node/bin:$PATH` et la base locale sur le port 5433.
- Aucune migration n'est prévue.
- Les tests de bout en bout utilisent le port 3100 et la base `ofrero_test`, partagés avec les autres sessions : ne les lance pas pendant qu'une autre session lance les siens.

## Global Constraints

- **Texte :** aucun emoji. Interface en français, au tutoiement.
- **Colonnes, dans l'ordre :** « À préparer » (`RECEIVED`), « Au four » (`IN_OVEN`), « Prêtes » (`READY`), « En livraison » (`OUT_FOR_DELIVERY`).
- **Commandes affichées :** créneau dans le jour de Paris donné, statut parmi ces quatre. Tri par `slotAt`, puis par `number`.
- **Libellés des actions,** repris tels quels de `StatusActions` : « Mettre au four », « Prête », « Partie en livraison », « Récupérée » (emporter) ou « Livrée » (livraison), « Non récupérée », « Annuler la commande ».
- **Confirmations d'annulation,** reprises à l'identique de `StatusActions`.
- **Autres textes exacts :**
  - « Rien pour l'instant. » ;
  - « En retard » ;
  - « Ticket sorti » et « Ticket en attente » ;
  - « Imprimer le ticket », « Voir le détail », « Appeler le client » ;
  - libellé accessible du menu : « Plus d'actions pour la commande n°0012 » (numéro sur 4 chiffres) ;
  - badges « Emporter », « Livraison », « À encaisser ».
- **Format d'un article :** `2× Reine · Large 33 cm · Bien cuite · + Œuf`.
  - Les choix suivent le nom, puis la cuisson (`COOKING_LABELS`, sans « Normale »), puis chaque supplément sous la forme `+ Nom`.
  - Séparateur : ` · `. Le signe de multiplication est `×` (U+00D7).
- **Rafraîchissement :** toutes les 30 s, suspendu pendant une action et quand `document.visibilityState !== "visible"`.
- **Mise en page :**
  - à partir de `lg`, quatre colonnes ;
  - en dessous, `Segmented` avec le libellé « Étape » et des options comme « À préparer 3 ». « À préparer » est choisi par défaut, et le choix n'est pas retenu.
- **Les autres écrans ne changent pas :** l'impression automatique (`KitchenPrinter`), l'alerte (`NewOrderAlert`), la page détail, et les chiffres du tableau de bord, qui passent seulement sous le tableau.

## Review Focus

1. **Deux appareils :** une carte que l'autre appareil a déjà fait avancer est touchée ici. Le serveur refuse ; la carte revient à sa place, affiche « Ce changement n'est plus possible : la page a été mise à jour. », et la page se rafraîchit. Test de bout en bout, tâche 3.
2. **Annulation abandonnée :** fermer la confirmation laisse la commande dans sa colonne. Test de bout en bout, tâche 3.
3. **Livraison sans complément d'adresse :** pas de ligne vide sur la carte. Tests d'intégration (tâche 2) et de bout en bout (tâche 3).
4. **Largeur téléphone (375 px) :** le sélecteur est visible, une seule colonne s'affiche, et la page ne défile pas en largeur. Test de bout en bout, tâche 3.
5. **Retard :** un créneau passé rend en retard une commande « À préparer » ou « Au four », mais jamais une commande « Prête » ou « En livraison ». Test unitaire, tâche 1.

---

### Task 1: Règles du tableau

**Files:**
- Create : `src/domain/service-board.ts`, `src/domain/service-board.test.ts`
- Modify :
  - `src/domain/order-status.ts` : y déplacer `actionLabel` ;
  - `src/components/admin/StatusActions.tsx` : l'importer au lieu de le définir.

**Interfaces :**
- Produces, `src/domain/service-board.ts` :
  - `type BoardColumn = "TO_PREPARE" | "IN_OVEN" | "READY" | "OUT_FOR_DELIVERY"` ;
  - `BOARD_COLUMNS: { id: BoardColumn; label: string }[]`, dans l'ordre et avec les libellés des contraintes ;
  - `interface BoardItem { quantity: number; name: string; cooking: Cooking; choices: string[]; supplements: string[] }` ;
  - `interface BoardOrder`, avec les champs suivants :
    - `id: string`, `number: number`, `slotAt: Date` ;
    - `mode: FulfillmentMode`, `status: OrderStatus`, `paymentMethod: PaymentMethod` ;
    - `firstName: string`, `phone: string`, `totalCents: number`, `printedAt: Date | null` ;
    - `address: { line1: string; line2: string | null; postalCode: string; city: string } | null` ;
    - `items: BoardItem[]` ;
  - `boardColumn(status: OrderStatus): BoardColumn | null` ;
  - `isLate(order: { status: OrderStatus; slotAt: Date }, now: Date): boolean` : vrai si le statut est `RECEIVED` ou `IN_OVEN` et que `slotAt < now` ;
  - `primaryAction(status: OrderStatus, mode: FulfillmentMode): OrderStatus | null` : la première étape de `nextStatuses` qui n'est ni `CANCELLED` ni `NOT_COLLECTED` ;
  - `itemSummary(item: BoardItem): string`.
- Produces, `src/domain/order-status.ts` : `actionLabel(to: OrderStatus, mode: FulfillmentMode): string`, le même comportement qu'aujourd'hui.

- [ ] **Step 1 : écrire `src/domain/service-board.test.ts`.**
  - `"each active status has its column"` :
    - `RECEIVED` donne `TO_PREPARE`, `IN_OVEN` donne `IN_OVEN`, `READY` donne `READY`, `OUT_FOR_DELIVERY` donne `OUT_FOR_DELIVERY` ;
    - `PENDING_PAYMENT`, `COMPLETED`, `CANCELLED`, `NOT_COLLECTED` et `FAILED` donnent `null` ;
    - `BOARD_COLUMNS.map((c) => c.label)` vaut `["À préparer", "Au four", "Prêtes", "En livraison"]`.
  - `"late only before the order left the oven"`, avec `now = 2026-11-19T18:30:00Z` et `slotAt = 18:15Z` :
    - vrai pour `RECEIVED` et `IN_OVEN` ;
    - faux pour `READY` et `OUT_FOR_DELIVERY` ;
    - faux pour `RECEIVED` avec `slotAt = 18:45Z`.
  - `"primary action follows the mode"` :
    - `RECEIVED` donne `IN_OVEN` ;
    - `IN_OVEN` donne `READY` à emporter et `OUT_FOR_DELIVERY` en livraison ;
    - `READY` et `OUT_FOR_DELIVERY` donnent `COMPLETED` ;
    - `PENDING_PAYMENT` et `COMPLETED` donnent `null`.
  - `"item summary"` :
    - `{ quantity: 2, name: "Reine", cooking: "WELL_DONE", choices: ["Large 33 cm"], supplements: ["Œuf"] }` donne `"2× Reine · Large 33 cm · Bien cuite · + Œuf"` ;
    - `{ quantity: 1, name: "Margarita", cooking: "NORMAL", choices: [], supplements: ["Œuf", "Chèvre"] }` donne `"1× Margarita · + Œuf · + Chèvre"` ;
    - un menu `{ quantity: 1, name: "Menu Tribu", cooking: "NORMAL", choices: ["Reine", "Margarita", "Coca-Cola 33 cl"], supplements: [] }` donne `"1× Menu Tribu · Reine · Margarita · Coca-Cola 33 cl"`.
  - `"action labels"` : `actionLabel("COMPLETED", "PICKUP")` vaut `"Récupérée"`, avec `"DELIVERY"` `"Livrée"`, et `actionLabel("IN_OVEN", "PICKUP")` vaut `"Mettre au four"`.
- [ ] **Step 2 : vérifier l'échec.** `npx vitest run --project unit src/domain/service-board.test.ts` : FAIL (module introuvable).
- [ ] **Step 3 : implémenter.**
  - `service-board.ts`.
  - Déplacer `actionLabel` dans `order-status.ts`.
  - `StatusActions` l'importe.
- [ ] **Step 4 : vérifier.** Le fichier : PASS. `npm run typecheck` : OK.
- [ ] **Step 5 : commit** `feat(admin): service board rules`.

### Task 2: Les commandes du tableau

**Files:**
- Modify : `src/server/admin/orders.ts`, `src/server/admin/orders.test.ts`

**Interfaces :**
- Consumes : `BoardOrder` et `BoardItem` (tâche 1).
- Produces : `listServiceBoard(date: string): Promise<BoardOrder[]>`.
  - Même fenêtre de jour que `listOrders` (`atParisTime(date, "00:00")` jusqu'au lendemain).
  - Statuts `RECEIVED`, `IN_OVEN`, `READY`, `OUT_FOR_DELIVERY` seulement.
  - Tri `[{ slotAt: "asc" }, { number: "asc" }]`.
  - Une seule requête avec `items: { include: { choices: { orderBy: { id: "asc" } }, supplements: true } }`, en gardant l'ordre de création des articles.
  - `address` vaut `null` pour l'emporter. `line2` garde `null` quand il n'y a pas de complément.

- [ ] **Step 1 : ajouter à `orders.test.ts`.**
  - `"the service board keeps today's orders that need the kitchen"` :
    - commandes au 2026-11-19 (`makeOrder` avec `slotAt` et `status`) : une `RECEIVED` à 19:30 Paris, une `IN_OVEN` à 19:00, une `PENDING_PAYMENT`, une `COMPLETED` et une `CANCELLED` le même jour, plus une `RECEIVED` le 2026-11-20 ;
    - `listServiceBoard("2026-11-19")` renvoie seulement la `IN_OVEN` puis la `RECEIVED`.
  - `"board cards carry the items and the delivery address"` :
    - une commande en livraison mise à jour avec `addressLine1: "12 rue des Lois"`, `addressLine2: null`, `postalCode: "31000"`, `city: "Toulouse"` ;
    - son article reçoit un choix (`label: "Taille"`, `name: "Large 33 cm"`) et un supplément (`name: "Œuf"`, `supplementId` d'un `makeSupplement`), créés par Prisma ;
    - résultat :
      - `items[0]` vaut `{ quantity: 1, name: <nom de l'article>, cooking: "NORMAL", choices: ["Large 33 cm"], supplements: ["Œuf"] }` ;
      - `address` vaut `{ line1: "12 rue des Lois", line2: null, postalCode: "31000", city: "Toulouse" }` ;
      - une commande à emporter a `address: null`.
- [ ] **Step 2 : vérifier l'échec.** `npx vitest run --project integration src/server/admin/orders.test.ts` : FAIL (`listServiceBoard` absent).
- [ ] **Step 3 : implémenter `listServiceBoard`.**
- [ ] **Step 4 : vérifier.** Le fichier : PASS.
- [ ] **Step 5 : commit** `feat(admin): service board orders`.

### Task 3: Le tableau sur le tableau de bord

**Files:**
- Create :
  - `src/components/admin/ServiceBoard.tsx`, `src/components/admin/BoardCard.tsx`
  - `e2e/service-board.spec.ts`, `e2e/make-delivery-order.ts`
- Modify :
  - `src/app/admin/page.tsx` : le tableau sous le titre, les chiffres en dessous ;
  - `e2e/helpers.ts` : `makeDeliveryOrder` ;
  - `README.md` : une ligne dans la mise en place en cuisine, « l'accueil de l'admin est le tableau de service ».

**Interfaces :**
- Consumes :
  - `listServiceBoard` (tâche 2) ;
  - `BOARD_COLUMNS`, `boardColumn`, `isLate`, `primaryAction`, `itemSummary` et `actionLabel` (tâche 1) ;
  - `nextStatuses` ;
  - `advanceOrderAction(orderId, to): Promise<{ ok: boolean; message?: string }>` ;
  - `Segmented` ;
  - `SNAPPY`.
- Produces :
  - `ServiceBoard({ orders, now }: { orders: BoardOrder[]; now: string })`, avec `now` en ISO, issu de `now()` côté serveur ;
  - `BoardCard({ order, now, onMove })` ;
  - `makeDeliveryOrder(firstName: string, line2?: string)`, qui lance `e2e/make-delivery-order.ts`.
    - Commande `DELIVERY`, `ONLINE`, `RECEIVED`, créneau `2026-11-19T18:45:00Z`, une Margarita.
    - Adresse : `12 rue des Lois`, `31000`, `Toulouse`. `line2` seulement s'il est donné.
    - Il refuse de s'exécuter hors d'une base `_test`.
- **Comportement** (spec, sections 7.1 à 7.4) :
  - **Statut affiché :** `ServiceBoard` garde un statut provisoire par commande. Au clic, la carte prend la colonne de sa nouvelle étape ; si l'étape est terminale, elle disparaît.
  - **Animation :** chaque carte est un `motion.li` avec `layout` et `layoutId={order.id}`, ressort `SNAPPY`, dans un `LayoutGroup`.
  - **Réponse du serveur :**
    - si `ok`, `router.refresh()` ;
    - sinon le statut provisoire est retiré, le message s'affiche sur la carte (`role="alert"`), puis `router.refresh()`.
  - **Menu :** `<details>` avec un `<summary>` au libellé accessible exact, fermé à Échap et au clic dehors.
  - **Rafraîchissement :** `setInterval` de 30 s qui appelle `router.refresh()` sauf pendant une action ou quand l'onglet est caché.

- [ ] **Step 1 : écrire `e2e/service-board.spec.ts`.** Admin connecté par `signIn` avec l'admin de seed ; toutes les vérifications portent sur `/admin`.
  - `"a pickup order goes from À préparer to done from its card"` :
    - `addFromMenu(page, "Margarita")`, puis `checkoutPickupAtCounter(page, { firstName: "Mila", email: "mila@exemple.fr" })` ;
    - dans la région « À préparer », la carte de Mila montre `19:30`, « Emporter », « À encaisser » et « 1× Margarita · Médium 26 cm » ;
    - « Mettre au four » : la carte est dans « Au four » ;
    - « Prête » : elle est dans « Prêtes » ;
    - « Récupérée » : elle n'est plus sur le tableau.
  - `"a delivery card shows the address and goes on the road"` :
    - `makeDeliveryOrder("Hugo")` ;
    - la carte montre « Livraison », « 12 rue des Lois » et « 31000 Toulouse », sans ligne vide ;
    - « Mettre au four », puis « Partie en livraison » : elle est dans « En livraison » ;
    - « Livrée » : elle disparaît.
  - `"cancelling asks first, and dismissing keeps the order"` :
    - menu de la carte, puis « Annuler la commande » ;
    - fermer la confirmation (`page.once("dialog", (d) => d.dismiss())`) : la carte reste dans « À préparer » ;
    - recommencer et accepter : elle disparaît.
  - `"a card changed on another device comes back with a message"` :
    - deux pages admin sur `/admin` ;
    - « Mettre au four » sur la première ;
    - sur la seconde, sans recharger, « Mettre au four » sur la même carte ;
    - le message « Ce changement n'est plus possible : la page a été mise à jour. » s'affiche ;
    - après rafraîchissement, la carte est dans « Au four ».
  - `"on a phone the board shows one step at a time"` :
    - `page.setViewportSize({ width: 375, height: 812 })` ;
    - le groupe « Étape » est visible ;
    - choisir « Au four » affiche cette colonne seule ;
    - `document.documentElement.scrollWidth <= 375`.
  - Chaque colonne est une région nommée par son libellé (`<section aria-labelledby>`), pour que `page.getByRole("region", { name: "Au four" })` la trouve.
- [ ] **Step 2 : vérifier l'échec.** `npx playwright test e2e/service-board.spec.ts` : FAIL (pas de région « À préparer » sur `/admin`).
- [ ] **Step 3 : implémenter** les composants, la page, le script et le helper de test, et le README.
- [ ] **Step 4 : vérifier.**
  - `npx playwright test e2e/service-board.spec.ts` : PASS.
  - `npm run typecheck && npm run lint` : OK.
- [ ] **Step 5 : commit** `feat(admin): service board on the dashboard`.

### Task 4: Vérification finale

- [ ] `npm run lint && npm run typecheck && npm test && npx playwright test` : tout passe, y compris `admin.spec.ts` et `two-factor.spec.ts`, inchangés.
- [ ] Sur le serveur de dev de ce worktree, avec la commande de livraison de test n°1 de la base locale, `/admin` affiche le tableau sans erreur dans la console du navigateur. La CSP est active.
