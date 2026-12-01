# Responsive : corrections ciblées Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Plus aucune page plus large que l'écran, la barre « Commander » sur tablette, des zones tactiles d'au moins 44 px, aucun texte sous 12 px et un menu admin sur téléphone. Le tout est verrouillé par un test de bout en bout.

**Architecture :**
- Un vérificateur de mise en page, `e2e/responsive.ts`, mesure dans le navigateur la largeur de la page, la taille des cibles et celle des textes.
- `e2e/responsive.spec.ts` le passe sur les pages client et admin aux largeurs prévues.
- Chaque défaut est corrigé dans le composant qui le produit, en classes Tailwind écrites mobile d'abord. Aucune logique métier ne change.

**Tech Stack :** Next.js 16.4, React 19, Tailwind 4.3 (variantes `max-md:`, `md:`, `lg:`), Radix Dialog via `src/components/ui/Sheet.tsx`, Playwright 1.65.

**Spec :** `docs/specs/2026-12-01-responsive-design.md`

**Commandes :**
- Depuis `/Users/sofian/Documents/GitHub/Portfolio-Project/.claude/worktrees/refonte-responsive-46fe09` (branche `claude/refonte-responsive-46fe09`), avec `export PATH=/Users/sofian/.local/node/bin:$PATH`.
- Playwright reconstruit l'application à chaque lancement (2 à 3 minutes). Il utilise le port 3100 et la base `ofrero_test`, partagés avec d'autres sessions : avant chaque `npx playwright test`, vérifier que `nc -z localhost 3100` échoue. Si un test non touché dépasse son délai de plusieurs minutes, c'est une course avec une autre session : le relancer seul.
- Le serveur de dev de cette session tourne sur le port 3004 (base `ofrero_responsive_test`), pour regarder à l'œil.

## Global Constraints

- **Texte :** aucun emoji. Interface en français, au tutoiement. Les noms accessibles existants des liens et boutons ne changent pas. Seul nouveau libellé : le bouton « Menu » de l'admin.
- **Largeurs testées :** 375, 768 et 1280 px.
- **Cible tactile :** au moins 44 × 44 px. Pages client à 375 et 768 px. Admin sous 768 px seulement : à partir de 768 px, l'admin garde ses tailles actuelles (sauf `Button`, voir tâche 4).
- **Texte :** au moins 12 px partout (`text-xs`). Plus aucun `text-[10px]` ni `text-[11px]` hors du ticket.
- **Barre d'action du bas :** visible sous 1024 px, masquée à partir de 1024 px (`lg:hidden`).
- **Aperçu « La carte » de l'accueil :** 1 colonne sous 768 px, 2 colonnes de 768 à 1023 px, 3 colonnes à partir de 1024 px.
- **Exceptions du vérificateur, et aucune autre :**
  - les liens au fil d'un texte ;
  - les éléments `.sr-only` (lien « Aller au contenu ») ;
  - le texte dans un `svg` ;
  - une case à cocher ou un bouton radio se mesure par son `label`.
- **Intouchables :**
  - `src/app/admin/commandes/[id]/ticket/page.tsx` (ticket 80 mm) ;
  - `src/app/livreur/` ;
  - le tableau de service à 1280 px et plus.
- **Pas de dépendance nouvelle, pas de migration.**
- **Pas de commit ni de push sans l'accord explicite de Sofian :** les tâches se terminent sans commit. La tâche 8 propose le découpage en commits.

## Review Focus

- **Un parcours e2e existant casse parce qu'un bouton a bougé ou grandi** (panier, commande, admin). Attendu : la suite complète reste verte. C'est vérifié en tâche 8.
- **La barre d'action du bas cache le bas des pages entre 768 et 1023 px** (pied de page, bouton « Valider la commande »). Attendu : `.pb-action-bar` réserve la place jusqu'à 1023 px. Le test de la tâche 2 vérifie que le dernier lien du pied de page reste cliquable à 768 px.
- **Le menu admin sur téléphone reste ouvert après navigation, ou ne marque pas la rubrique courante.** Attendu : il se ferme et la rubrique ouverte porte `aria-current="page"`. Test de la tâche 6.
- **Les étiquettes du suivi passées en 12 px débordent à 375 px** (« EN LIVRAISON »). Attendu : elles vont à la ligne, la page ne s'élargit pas. Le contrôle de largeur de la tâche 3 couvre `/suivi`.
- **Le panneau ouvert (fiche produit, panier) garde des cibles trop petites que la page derrière masque.** Attendu : les panneaux sont mesurés à part (`scope: "[role=dialog]"`). Tâche 5.

---

### Task 1 : Vérificateur de mise en page et aperçu « La carte » de l'accueil

**Files :**
- Create : `e2e/responsive.ts`, `e2e/responsive.spec.ts`, `src/components/menu/CategoryChips.tsx`
- Modify : `src/components/home/MenuPreview.tsx:17-27`, `src/components/menu/MenuList.tsx:24-35`

**Interfaces :**
- Produces (`e2e/responsive.ts`) :
  - `export const MIN_TARGET_PX = 44; export const MIN_TEXT_PX = 12;`
  - `export type LayoutReport = { overflowPx: number; smallTargets: string[]; tinyTexts: string[] }`
  - `export async function inspectLayout(page: Page, scope = "body"): Promise<LayoutReport>`
  - `export async function expectGoodLayout(page: Page, opts: { touch: boolean; scope?: string; checks?: Array<"targets" | "text"> }): Promise<void>`
- Produces (`src/components/menu/CategoryChips.tsx`) : `export function CategoryChips({ items }: { items: { label: string; href: string }[] })`

- [ ] **Step 1 : Écrire `inspectLayout` et `expectGoodLayout`.**
  - `inspectLayout` attend `document.fonts.ready`, puis mesure dans `page.evaluate` (fonction autonome, sans import).
  - `overflowPx` = `document.documentElement.scrollWidth - document.documentElement.clientWidth`, mesuré sur toute la page, quel que soit `scope`.
  - `smallTargets` : dans `scope`, les éléments `a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=radio], [role=checkbox], [role=tab]` visibles (rectangle non nul, `visibility` non `hidden`), hors `[aria-hidden=true]` et `.sr-only`. On exclut un `a` dont le parent contient un nœud texte non vide autre que lui (lien au fil d'un texte). Une case ou un radio se mesure par `closest("label")` s'il existe. On retient ceux dont la largeur ou la hauteur est sous `MIN_TARGET_PX`. Format de chaque entrée : `` `${w}x${h} ${tag} "${texte ou aria-label, 30 caractères}"` ``.
  - `tinyTexts` : dans `scope`, les éléments qui ont un nœud texte propre non vide, un rectangle non nul, ne sont ni dans un `svg` ni `.sr-only`, et dont la `font-size` calculée est sous `MIN_TEXT_PX`.
  - `expectGoodLayout` : `expect(overflowPx, "largeur").toBe(0)` toujours. Si `touch`, ajouter les contrôles de `checks` (par défaut les deux) : `"targets"` donne `expect(smallTargets, "cibles < 44 px").toEqual([])`, et `"text"` donne `expect(tinyTexts, "textes < 12 px").toEqual([])`. Chaque message commence par le chemin de la page.
- [ ] **Step 2 : Écrire les tests de largeur client dans `e2e/responsive.spec.ts`.**
  - `test.describe.configure({ mode: "serial" })` et `test.use({ reducedMotion: "reduce" })`. Importer `test`, `expect` depuis `./fixtures`.
  - Pour `width` de `[375, 768, 1280]`, un `describe` avec `test.use({ viewport: { width, height: 900 } })`. Le test `public pages fit the screen` passe `expectGoodLayout(page, { touch: false })` sur `/`, `/carte`, `/editions`, `/cgv`, `/mentions-legales`, `/compte/connexion`, `/compte/inscription`, `/compte/mot-de-passe`, après `goto` et `waitForLoadState("networkidle")`.
  - Le test `the menu preview has N columns` (N = 1, 2, 3 selon la largeur) :
    - dans `page.getByRole("region", { name: "La carte" })`, prendre les boutons dont le nom finit par « Personnaliser et ajouter » ;
    - compter les valeurs distinctes de `Math.round(boundingBox().x)` ;
    - `expect(count).toBe(N)`.
- [ ] **Step 3 : Lancer et constater l'échec.**
  - Commande : `npx playwright test e2e/responsive.spec.ts`.
  - Attendu : FAIL. À 375 et 768 px, « largeur » est supérieur à 0 sur `/`. À 768 px, `the menu preview has 2 columns` reçoit 3.
- [ ] **Step 4 : Créer `CategoryChips` et l'utiliser dans les deux composants.**
  - Le composant reprend la bande défilante de `MenuList` (`ul.flex.gap-2.overflow-x-auto`), avec des pastilles `whitespace-nowrap` et `min-h-11 inline-flex items-center`, même dessin qu'aujourd'hui.
  - `MenuList` lui passe `{ label: c.name, href: "#" + anchor(c.name) }` et garde sa `nav aria-label="Catégories"` collante.
  - `MenuPreview` lui passe ses `categories`, et sa grille devient `md:grid-cols-2 lg:grid-cols-3`.
- [ ] **Step 5 : Relancer.**
  - Commande : `npx playwright test e2e/responsive.spec.ts`.
  - Attendu : PASS.

### Task 2 : Barre d'action du bas jusqu'à 1023 px

**Files :**
- Modify : `src/components/site/ActionBar.tsx:26`, `src/app/globals.css:112-121`
- Test : `e2e/responsive.spec.ts`

**Interfaces :**
- Consumes : `addFromMenu(page, "Margarita")` de `e2e/helpers.ts` (ouvre le panier ensuite : fermer avec `Escape`).

- [ ] **Step 1 : Écrire `the action bar shows the cart below 1024px`.**
  - À 768 px :
    - après `addFromMenu(page, "Margarita")` puis `Escape`, sur `/carte` : `expect(page.getByRole("link", { name: /^Commander · 1 article/ })).toBeVisible()` ;
    - sur `/cgv`, faire défiler jusqu'en bas, puis `getByRole("link", { name: "Conditions générales de vente" }).last().click({ trial: true })` réussit (pas masqué par la barre).
  - À 1280 px, même panier : `expect(page.getByRole("link", { name: /^Commander · 1 article/ })).toBeHidden()`.
- [ ] **Step 2 : Lancer**, avec `-g "action bar"`. Attendu : FAIL à 768 px (lien caché).
- [ ] **Step 3 : Implémenter.**
  - `ActionBar` : `md:hidden` devient `lg:hidden`.
  - `.pb-action-bar` : la remise à zéro passe de `min-width: 768px` à `min-width: 1024px`.
  - Mettre à jour le commentaire « Hidden from 768px » de `ActionBar`.
- [ ] **Step 4 : Relancer.** Attendu : PASS.

### Task 3 : Aucun texte sous 12 px sur le site client

**Files :**
- Modify :
  - `src/components/order/TrackingView.tsx:98,114` ;
  - `src/components/site/Header.tsx:86` (pastille du panier) ;
  - `src/components/home/ReorderCard.tsx:67`, `src/components/home/PollCard.tsx:42`, `src/components/home/NextEditionTeaser.tsx:34`, `src/components/home/Countdown.tsx:38` ;
  - `src/app/(site)/page.tsx:63`.
- Test : `e2e/responsive.spec.ts`

**Interfaces :**
- Consumes : `makeDeliveryOrder(firstName): { id, trackingToken }` de `e2e/helpers.ts`.

- [ ] **Step 1 : Écrire `public pages and tracking have readable text`.**
  - Pour 375 et 768 px, sur les pages publiques de la tâche 1 et sur `/suivi/${makeDeliveryOrder("Lina").trackingToken}` : `expectGoodLayout(page, { touch: true, checks: ["text"] })`. Les cibles viennent en tâche 4.
- [ ] **Step 2 : Lancer**, avec `-g "readable text"`. Attendu : FAIL. Textes de 10-11 px listés : « Reçue », « Au four », « Le mot des frères », « Disparaît dans », « J+19 / 61 », et la pastille du panier si elle est visible.
- [ ] **Step 3 : Implémenter.** Remplacer `text-[10px]` et `text-[11px]` par `text-xs` dans les fichiers listés. Garder majuscules et espacement des lettres. Les étapes du suivi peuvent passer sur deux lignes.
- [ ] **Step 4 : Relancer.** Attendu : PASS. Vérifier aussi `grep -rn 'text-\[1[01]px\]' src --include='*.tsx'` : seul le ticket peut encore sortir.

### Task 4 : Cibles tactiles de l'en-tête, du pied de page et des boutons partagés

**Files :**
- Modify :
  - `src/components/site/Header.tsx` (lien du logo, liens « La carte » et « Les éditions », icônes compte et panier `size-10` vers `size-11`) ;
  - `src/components/site/Footer.tsx` (tous les liens) ;
  - `src/components/home/VisitInfo.tsx` (téléphone et adresse) ;
  - `src/components/home/MenuPreview.tsx` (« Voir toute la carte ») ;
  - `src/components/ui/Button.tsx:16` (taille `md` : `h-10` vers `h-11`).
- Test : `e2e/responsive.spec.ts`

- [ ] **Step 1 : Écrire `public pages have finger-sized targets`.** Pour 375 et 768 px, sur les pages publiques de la tâche 1 : `expectGoodLayout(page, { touch: true })` (cibles et textes).
- [ ] **Step 2 : Lancer**, avec `-g "finger-sized"`. Attendu : FAIL, avec dans la liste le logo (51x36), « La carte » (78x36), « Mon compte » (40x40), les liens du pied de page (17 à 20 px de haut) et « Voir toute la carte ».
- [ ] **Step 3 : Implémenter.**
  - Agrandir la zone de toucher sans changer le dessin : `min-h-11` avec `inline-flex items-center` (ou une marge verticale interne) sur les liens, et `size-11` sur les icônes.
  - Le pied de page garde sa mise en page en colonnes.
  - `Button` taille `md` passe à `h-11` à toutes les largeurs : c'est le seul contrôle partagé qui grandit aussi sur l'admin ordinateur (+4 px).
- [ ] **Step 4 : Relancer.** Attendu : PASS.

### Task 5 : Cibles tactiles du parcours de commande et du compte

**Files :**
- Create : `e2e/make-customer.ts`
- Modify :
  - `e2e/helpers.ts` (ajout de `makeCustomer`) ;
  - `src/components/ui/Sheet.tsx:94` (bouton Fermer `size-10` vers `size-11`) ;
  - `src/components/menu/QuantityStepper.tsx:38` (`size-9` vers `size-11`) ;
  - `src/components/cart/CartSheet.tsx:78` (« Retirer ») ;
  - `src/components/ui/Segmented.tsx:57` (`py-2.5` vers `py-3`) ;
  - `src/components/order/ModeStep.tsx` (boutons de créneau) ;
  - `src/components/order/DetailsStep.tsx` (retour « ← À emporter · 19:30 ») ;
  - `src/app/(site)/compte/page.tsx:126` (lien « Suivi »).
- Test : `e2e/responsive.spec.ts`

**Interfaces :**
- Produces :
  - `e2e/make-customer.ts <email> <password>` : crée un compte client vérifié sur la base `*_test`, avec le même garde-fou que `e2e/make-admin.ts`, sans le rôle admin.
  - `export function makeCustomer(email: string, password: string): void` dans `e2e/helpers.ts`, sur le modèle de `makeAdmin`.
- Consumes : `signIn`, `grantStamps`, `addFromMenu`, `randomPhone` de `e2e/helpers.ts`.

- [ ] **Step 1 : Écrire `ordering and account have finger-sized targets`**, pour 375 et 768 px, avec `expectGoodLayout(..., { touch: true })` à chaque étape :
  - sur `/carte`, ouvrir la fiche « Margarita » (bouton `/^Margarita,/`) puis mesurer avec `scope: "[role=dialog]"` ;
  - ajouter au panier, ouvrir le panier (bouton `/^Panier/`) puis mesurer avec `scope: "[role=dialog]"` ;
  - sur `/commande`, mesurer l'étape 1. Choisir « 19:30 », « Continuer », mesurer l'étape 2 ;
  - avec `makeCustomer("responsive@exemple.fr", "motdepasse-resp")`, `grantStamps(...)` (3 tampons), puis `signIn(...)`, mesurer `/compte`.
- [ ] **Step 2 : Lancer**, avec `-g "ordering and account"`. Attendu : FAIL, avec dans la liste :
  - « Fermer » (40x40), « − » et « + » (36x36), « Retirer » (37x16) ;
  - les créneaux (40 px de haut), « À emporter » et « Livraison » (40 px) ;
  - « ← À emporter · 19:30 » (20 px), « Suivi » (32x28).
- [ ] **Step 3 : Implémenter** les tailles listées dans **Files**, avec la même méthode qu'en tâche 4 (zone de toucher agrandie, dessin inchangé).
- [ ] **Step 4 : Relancer.** Attendu : PASS.

### Task 6 : Menu de l'admin sur téléphone

**Files :**
- Modify : `src/components/admin/AdminNav.tsx`, `src/app/admin/layout.tsx:12-14` si l'en-tête du panneau l'exige
- Test : `e2e/responsive.spec.ts`

**Interfaces :**
- Consumes : `Sheet({ open, onOpenChange, title, children })` de `src/components/ui/Sheet.tsx`, et `signIn(page, testEnv.ADMIN_EMAIL!, testEnv.ADMIN_PASSWORD!)`.

- [ ] **Step 1 : Écrire `the admin menu opens on phones`.**
  - À 375 px, sur `/admin` :
    - `getByRole("button", { name: "Menu" })` est visible ;
    - le clic ouvre `getByRole("dialog", { name: "Administration" })`, qui contient 14 liens (les 13 rubriques et « Voir le site ») ;
    - « Tableau de bord » y porte `aria-current="page"` ;
    - un clic sur « Produits » mène à `/admin/produits`, et le dialogue a disparu (`toHaveCount(0)`).
  - À 1280 px : pas de bouton « Menu », et `getByRole("navigation", { name: "Administration" }).getByRole("link", { name: "Produits" })` est visible.
  - Définir dans le spec `async function adminPaths(page: Page): Promise<string[]>`, réutilisée en tâche 7 :
    - chemins fixes : `/admin`, `/admin/commandes`, `/admin/produits`, `/admin/categories`, `/admin/choix`, `/admin/supplements`, `/admin/horaires`, `/admin/livraison`, `/admin/editions`, `/admin/soirees`, `/admin/votes`, `/admin/fidelite`, `/admin/utilisateurs` ;
    - plus `/admin/commandes/${makeDeliveryOrder("Noa").id}` ;
    - plus le `href` du lien « Margarita » de `/admin/produits` ;
    - plus le `href` du lien de `makeCustomer("fiche@exemple.fr", "motdepasse-fiche")` sur `/admin/utilisateurs`.
  - Ajouter `admin pages fit the screen` à 375 et 1280 px : `expectGoodLayout(page, { touch: false })` sur chaque chemin de `adminPaths`.
- [ ] **Step 2 : Lancer**, avec `-g "admin menu|admin pages fit"`. Attendu : FAIL (pas de bouton « Menu »).
- [ ] **Step 3 : Implémenter `AdminNav`.**
  - Sous 768 px : une barre avec le logo, « Admin » et un bouton « Menu » (44 px), qui ouvre `Sheet` titré « Administration » avec la même liste de liens.
  - Les liens font 44 px de haut et ferment le panneau au clic (état `open` remis à `false` quand `pathname` change).
  - À partir de 768 px, la colonne actuelle ne change pas : bandeau masqué par `md:hidden`, liste latérale `hidden md:block`.
  - La liste `LINKS` et la fonction `active` sont partagées par les deux affichages.
- [ ] **Step 4 : Relancer.** Attendu : PASS. Si `admin pages fit the screen` échoue sur une page, corriger ce débordement ici.

### Task 7 : Contrôles denses de l'admin sur téléphone

**Files :**
- Modify, en ajoutant des tailles en `max-md:` uniquement (`max-md:min-h-11`, `max-md:min-w-11`, `max-md:size-11`) :
  - `src/components/admin/NewOrderAlert.tsx` (« Activer le son ») et `BoardCard.tsx` (« ··· ») ;
  - `src/components/admin/OrdersFilters.tsx` (date, mode, « En cours seulement ») ;
  - `src/app/admin/commandes/page.tsx` (téléphone, « Imprimer »), `src/app/admin/commandes/[id]/page.tsx` (« ← Commandes », « Imprimer le ticket ») ;
  - `src/app/admin/utilisateurs/[id]/page.tsx` (« ← Utilisateurs »), `src/components/admin/RoleToggle.tsx` ;
  - `src/app/admin/page.tsx` (« Commandes du jour »), `src/app/admin/produits/page.tsx` (« Nouveau produit ») ;
  - `src/components/admin/CategoriesManager.tsx` (▲ ▼, cases « Pizzas », « Menus », « Supprimer ») ;
  - `src/components/admin/OptionGroupsManager.tsx` (↑ ↓, « Actif », « Retirer », « + Ajouter une option », « Supprimer ») ;
  - `src/components/admin/SupplementsManager.tsx` (« Actif », « Supprimer ») ;
  - `src/components/admin/HoursManager.tsx` (heures, « × », « + service ») ;
  - `src/components/admin/ZonesManager.tsx` (« Zone active », « Modifier », « Supprimer ») ;
  - `src/components/admin/EditionsManager.tsx`, `MatchNightsManager.tsx`, `PollsManager.tsx` (« Modifier », « Supprimer », boutons d'ajout).
- Test : `e2e/responsive.spec.ts`

**Interfaces :**
- Consumes : `adminPaths(page)` de la tâche 6.

- [ ] **Step 1 : Écrire `admin pages have finger-sized targets on phones`.** À 375 px, `expectGoodLayout(page, { touch: true })` sur chaque chemin de `adminPaths`.
- [ ] **Step 2 : Lancer**, avec `-g "admin pages have"`. Attendu : FAIL, avec les contrôles listés dans **Files**.
- [ ] **Step 3 : Implémenter.**
  - Corriger chaque élément signalé dans le composant qui le rend, en `max-md:` seulement.
  - Si le test signale un composant absent de la liste, le corriger de la même façon et l'ajouter au compte rendu de la tâche.
- [ ] **Step 4 : Relancer.** Attendu : PASS.
- [ ] **Step 5 : Vérifier le bureau.** À 1280 px dans le navigateur intégré (serveur du port 3004), `/admin/choix` et `/admin/horaires` gardent leur densité actuelle.

### Task 8 : Vérification complète et proposition de commits

- [ ] **Step 1 :** `npm run lint` et `npm run typecheck`. Attendu : aucune erreur.
- [ ] **Step 2 :** `npm run test:unit` puis `npm run test:int`. Attendu : tout vert. Aucun test unitaire ou d'intégration n'est ajouté : aucune logique ne change, seulement de la présentation.
- [ ] **Step 3 :** port 3100 libre, puis `npx playwright test`. Attendu : toute la suite verte, `responsive.spec.ts` compris. Relancer seul un fichier tombé sur un délai dépassé dû à une autre session.
- [ ] **Step 4 : Passage à l'œil** dans le navigateur intégré, à 375, 768 et 1280 px, sur l'accueil, `/carte` (avec fiche et panier), `/commande`, `/suivi`, `/compte`, `/admin` et `/admin/choix`. Comparer avec les captures de l'état des lieux.
- [ ] **Step 5 :** proposer à Sofian un commit par tâche (messages au format du dépôt, par exemple `fix(site): the home menu preview fits phones and tablets`), et ne commiter qu'avec son accord.
