# Identité O'Frero Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Faire sentir qu'on commande chez O'Frero. L'en-tête montre la bande lisible du logo. L'accueil s'ouvre sur « Salut, c'est les frères. », avec un four dessiné au crayon qui suit l'état réel du four. L'édition est resserrée juste dessous, et le panier vide parle comme les frères.

**Architecture :**
- L'état du four est une fonction pure, dans `src/domain/oven.ts`. La page d'accueil (serveur) lui passe les horaires et les fermetures.
- Un composant client `Welcome` affiche la pastille, le titre, l'accroche et le dessin, et recalcule l'état toutes les 30 s à partir de l'heure du serveur, comme `Countdown`.
- Le dessin est un SVG React (`OvenSketch`) animé en CSS depuis `globals.css`.

**Tech Stack :** Next.js 16, React 19, Tailwind 4, `next/font/google`, Vitest, Playwright.

**Spec :** `docs/specs/2026-12-01-identite-ofrero-design.md`

**Commandes :**
- Depuis `/Users/sofian/Documents/GitHub/Portfolio-Project/.claude/worktrees/cranky-goldberg-4aae1b` (branche `claude/cranky-goldberg-4aae1b`), avec `export PATH=/Users/sofian/.local/node/bin:$PATH` et la base locale sur le port 5433 (`npm run db:local`).
- Tests de bout en bout : base de test propre à ce worktree (voir Task 1) et `E2E_PORT=3120 npx playwright test ...`. Ne pas utiliser le port 3100 ni la base `ofrero_test`, partagés avec les autres sessions.
- Aucune migration.

## Global Constraints

- **Ordre :** ne rien coder avant que la branche `claude/refonte-responsive-46fe09` soit fusionnée dans `main`. Ses règles s'appliquent aux nouveaux éléments : cibles d'au moins 44 px sur les pages client, aucun texte sous 12 px, aucune page plus large que l'écran.
- **Texte :** aucun emoji. Interface en français, au tutoiement. Apostrophe droite `'` dans les textes (comme le reste du site).
- **Textes exacts :**
  - titre de l'accueil : « Salut, c'est les frères. » ; connecté : « Salut {prénom}, c'est les frères. » ;
  - accroche : « O'Frero, pizzas au feu de bois » ;
  - sur-titre de l'édition : « En ce moment chez nous » ;
  - panier vide (feuille du panier) : « Rien pour l'instant. Choisis tes pizzas, on s'occupe du feu. » ;
  - commande vide (`/commande`) : « Ton panier est vide. Choisis tes pizzas, on s'occupe du feu. »
- **Pastille du four, textes exacts** (heures de Paris, format « 18 h », « 12 h 30 ») :
  - « Le four est allumé · jusqu'à 22 h » ;
  - « On allume le four à 18 h » ;
  - « Le four se repose · on rallume à 18 h » ;
  - « Four éteint · on rallume demain à 18 h » ;
  - « Four éteint · on rallume samedi à 12 h » ;
  - « Fermé aujourd'hui · on rallume demain à 18 h » ;
  - « Four éteint pour le moment » ;
  - « Fermé aujourd'hui ».
- **Police d'accroche :** Cabin Sketch, graisse 700, par `next/font/google`, utilisée uniquement pour l'accroche.
- **Pas de nouvelle dépendance.** Pas de script en ligne (CSP avec nonce) ; les styles en ligne sont permis.
- **Ne changent pas :** le nom accessible du lien d'accueil (« O'Frero Pizza, accueil »), la barre d'action du bas (`HomeActionBar`), le message serveur `EMPTY` de `src/server/orders.ts`, le suivi, « Le mot des frères ».
- **Commits :** seulement après l'accord de Sofian. Auteur : Sofian (déjà réglé dans la config git du dépôt). Aucune mention de Claude : ni `Co-Authored-By`, ni « Generated with ».

## Review Focus

- **Un four ouvert une seule fois par semaine :** le jeudi à 23 h, avec un seul service le jeudi, la pastille annonce « on rallume jeudi à 18 h » et non « pour le moment ». La recherche du prochain service couvre les 7 jours qui suivent aujourd'hui. Test dans Task 1.
- **Une page laissée ouverte à l'heure de fermeture :** à 22 h, la pastille et le dessin passent à « éteint » sans recharger. Vérification manuelle dans Task 3.
- **Un prénom long sur un petit téléphone** (« Marie-Christine », 360 px) : le titre passe à la ligne, la page ne déborde pas, le texte reste lisible devant le dessin. Un prénom fait d'espaces compte comme absent. Tests dans Task 3.
- **L'en-tête à 360 px de large :** la bande du logo et les trois commandes tiennent sans débordement. Test dans Task 2.
- **Un appareil qui demande moins d'animations :** les flammes et la fumée ne bougent pas. Test dans Task 3.

---

### Task 1: État du four

**Files:**
- Create: `src/domain/oven.ts`
- Test: `src/domain/oven.test.ts`

**Interfaces:**
- Consumes: `ServiceWindowLike` (`src/domain/types.ts`), `parisDateKey`, `parisWeekday`, `atParisTime`, `addDaysToKey` (`src/lib/time.ts`).
- Produces: `export interface OvenStatus { lit: boolean; label: string }` et `export function ovenStatus(o: { now: Date; hours: ServiceWindowLike[]; closures: string[] }): OvenStatus`.

- [ ] **Step 1: Mettre la branche à jour et préparer le worktree**

```bash
git rebase main
cp /Users/sofian/Documents/GitHub/Portfolio-Project/.worktrees/alerte-commande/.env .
cp /Users/sofian/Documents/GitHub/Portfolio-Project/.worktrees/alerte-commande/.env.test .
npm install && npx prisma generate
```

Avant le rebase, vérifie que `git log main --oneline | head` contient la fusion de la branche responsive ; sinon, arrête-toi. Dans `.env.test` (non versionné), remplace le nom de base de `DATABASE_URL` par `ofrero_test_identite`, puis crée cette base une fois sur le serveur du port 5433. Attendu : `npm run test:unit` passe.

- [ ] **Step 2: Écrire les tests**

Dans `src/domain/oven.test.ts`, horaires `HOURS` = ceux de `prisma/data/catalog.ts` (lundi à vendredi 18:00–22:00 ; samedi et dimanche 12:00–13:30 et 18:00–22:00). Un test par ligne, `ovenStatus({ now: new Date(iso), hours, closures })` :

| Test | `now` (UTC) | `hours` | `closures` | Attendu |
|---|---|---|---|---|
| allumé pendant le service | `2026-11-19T18:02:00Z` | HOURS | `[]` | `{ lit: true, label: "Le four est allumé · jusqu'à 22 h" }` |
| ouverture incluse | `2026-11-19T17:00:00Z` | HOURS | `[]` | `lit: true` |
| fermeture exclue | `2026-11-19T21:00:00Z` | HOURS | `[]` | `{ lit: false, label: "Four éteint · on rallume demain à 18 h" }` |
| avant le premier service | `2026-11-19T09:00:00Z` | HOURS | `[]` | `"On allume le four à 18 h"`, éteint |
| entre deux services | `2026-11-21T14:00:00Z` | HOURS | `[]` | `"Le four se repose · on rallume à 18 h"` |
| demain midi | `2026-11-20T22:00:00Z` | HOURS | `[]` | `"Four éteint · on rallume demain à 12 h"` |
| demi-heure | `2026-11-19T09:00:00Z` | `[{ weekday: 4, opensAt: "12:30", closesAt: "14:00" }]` | `[]` | `"On allume le four à 12 h 30"` |
| fermeture exceptionnelle en plein service | `2026-11-19T18:02:00Z` | HOURS | `["2026-11-19"]` | `{ lit: false, label: "Fermé aujourd'hui · on rallume demain à 18 h" }` |
| lendemain fermé | `2026-11-19T22:00:00Z` | HOURS | `["2026-11-20"]` | `"Four éteint · on rallume samedi à 12 h"` |
| dans six jours | `2026-11-17T09:00:00Z` | `[{ weekday: 1, opensAt: "18:00", closesAt: "22:00" }]` | `[]` | `"Four éteint · on rallume lundi à 18 h"` |
| une fois par semaine | `2026-11-19T22:00:00Z` | `[{ weekday: 4, opensAt: "18:00", closesAt: "22:00" }]` | `[]` | `"Four éteint · on rallume jeudi à 18 h"` |
| aucun horaire | `2026-11-19T18:02:00Z` | `[]` | `[]` | `"Four éteint pour le moment"` |
| fermé sans horaire | `2026-11-19T18:02:00Z` | `[]` | `["2026-11-19"]` | `"Fermé aujourd'hui"` |
| passage à l'heure d'hiver | `2026-10-24T21:00:00Z` | HOURS | `[]` | `"Four éteint · on rallume demain à 12 h"` |
| jour du passage à l'heure d'hiver | `2026-10-25T11:30:00Z` | HOURS | `[]` | `"Le four est allumé · jusqu'à 13 h 30"` |
| jour du passage à l'heure d'été | `2026-03-29T16:30:00Z` | HOURS | `[]` | `"Le four est allumé · jusqu'à 22 h"` |

- [ ] **Step 3: Vérifier qu'ils échouent**

Run: `npx vitest run --project unit src/domain/oven.test.ts`
Expected: FAIL, module `./oven` introuvable.

- [ ] **Step 4: Écrire `ovenStatus` dans `src/domain/oven.ts`**

Ordre de décision :
1. Aujourd'hui (jour de Paris) est-il dans `closures` ? Alors préfixe « Fermé aujourd'hui », et on passe à la recherche des jours suivants.
2. Sinon, on regarde les services d'aujourd'hui, triés par `opensAt`, bornes calculées avec `atParisTime` :
   - si l'on est dans un service (de `opensAt` inclus à `closesAt` exclu), on renvoie « allumé » ;
   - sinon, s'il reste un service plus tard aujourd'hui, on renvoie « On allume… » quand aucun service n'est encore fini aujourd'hui, et « Le four se repose… » sinon ;
   - sinon, préfixe « Four éteint ».
3. Jours suivants : décalages de 1 à 7 avec `addDaysToKey`, en sautant les jours fermés. Le jour de la semaine se calcule avec `parisWeekday(atParisTime(day, "12:00"))`, comme dans `slots.ts`. On garde le premier service trouvé : « demain » pour le décalage 1, sinon le nom du jour en minuscules (« lundi » … « dimanche »).
4. Rien trouvé : « Four éteint pour le moment », ou « Fermé aujourd'hui » seul.

Format d'heure, privé au module : `"18:00"` → `"18 h"`, `"12:30"` → `"12 h 30"`.

- [ ] **Step 5: Vérifier qu'ils passent**

Run: `npx vitest run --project unit src/domain/oven.test.ts`
Expected: PASS (16 tests).

- [ ] **Step 6: Commit** (si Sofian l'a autorisé)

```bash
git add src/domain/oven.ts src/domain/oven.test.ts
git commit -m "feat(site): the oven's real state from the opening hours"
```

---

### Task 2: En-tête et pied de page

**Files:**
- Create: `public/logo-bandeau.png`
- Modify: `src/components/site/Header.tsx` (le `<Image src="/logo.png" …>` du lien d'accueil)
- Modify: `src/components/site/Footer.tsx` (au-dessus de `<p className="font-display text-3xl">{SITE.name}</p>`)
- Test: `e2e/identite.spec.ts` (nouveau)

**Interfaces:**
- Produces: l'image `/logo-bandeau.png`, 1400 × 259 px.

- [ ] **Step 1: Écrire le test de bout en bout**

`e2e/identite.spec.ts`, avec `import { expect, test } from "./fixtures";` :
- `test("the header shows the readable band of the logo")` : sur `/`, `page.getByRole("link", { name: "O'Frero Pizza, accueil" }).locator("img")` a un attribut `src` qui contient `logo-bandeau`.
- `test("the header fits a 360 px phone")` : `page.setViewportSize({ width: 360, height: 780 })`. Pour `/` puis `/carte`, `document.documentElement.scrollWidth` vaut au plus 360.

- [ ] **Step 2: Vérifier qu'il échoue**

Run: `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts`
Expected: FAIL sur `logo-bandeau`.

- [ ] **Step 3: Créer l'image**

```bash
cp public/logo.png public/logo-bandeau.png
sips -c 650 3508 --cropOffset 912 0 public/logo-bandeau.png
sips -Z 1400 public/logo-bandeau.png
```

Attendu : `sips -g pixelWidth -g pixelHeight public/logo-bandeau.png` donne 1400 × 259. Sur fond sombre, on voit les deux étoiles, les filets et « O'FRERO », sans le texte « Pizza au feu de bois ».

- [ ] **Step 4: Brancher l'image**

- `Header.tsx` : `src="/logo-bandeau.png"`, `width={1400} height={259}`. Hauteur 28 px sous 768 px, 32 px au-dessus (`h-7 md:h-8 w-auto`). Garde `priority` et `alt=""`. Si 360 px déborde avec les icônes à 44 px de la branche responsive, la bande descend à 24 px sous 380 px.
- `Footer.tsx` : le badge rond `/logo.png` (`width={102} height={72}`, environ 96 px de haut, `alt=""`) juste au-dessus du nom.

- [ ] **Step 5: Vérifier qu'il passe**

Run: `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts`
Expected: PASS.

- [ ] **Step 6: Commit** (si Sofian l'a autorisé)

```bash
git add public/logo-bandeau.png src/components/site/Header.tsx src/components/site/Footer.tsx e2e/identite.spec.ts
git commit -m "feat(site): the header shows the O'Frero band of the logo"
```

---

### Task 3: Bloc d'accueil et four au crayon

**Files:**
- Create: `src/domain/welcome.ts`, `src/domain/welcome.test.ts`
- Create: `src/components/home/OvenSketch.tsx`
- Create: `src/components/home/Welcome.tsx`
- Modify: `src/app/layout.tsx` (police), `src/app/globals.css` (thème et animations)
- Modify: `src/app/(site)/page.tsx` (`getClosures`, `Welcome` en premier enfant de `ProductSheetProvider`)
- Modify: `e2e/identite.spec.ts`, `e2e/account.spec.ts`

**Interfaces:**
- Consumes: `ovenStatus`, `OvenStatus` (Task 1) ; `getClosures()` de `src/server/settings.ts`.
- Produces :
  - `export function greeting(firstName: string | null | undefined): string` ;
  - `export function OvenSketch({ lit, className }: { lit: boolean; className?: string })` ;
  - `export function Welcome({ firstName, hours, closures, serverNow }: { firstName: string | null; hours: ServiceWindowLike[]; closures: string[]; serverNow: Date })` (composant client) ;
  - la classe Tailwind `font-sketch`.

- [ ] **Step 1: Écrire les tests unitaires de `greeting`**

`src/domain/welcome.test.ts` :
- `greeting(null)`, `greeting(undefined)`, `greeting("")` et `greeting("   ")` valent tous `"Salut, c'est les frères."` ;
- `greeting(" Inès ")` vaut `"Salut Inès, c'est les frères."` ;
- `greeting("Marie-Christine")` vaut `"Salut Marie-Christine, c'est les frères."`.

- [ ] **Step 2: Écrire les tests de bout en bout**

Dans `e2e/identite.spec.ts` :
- `test("the home page welcomes you at the counter")` : sur `/`, le titre de niveau 1 a pour texte `"Salut, c'est les frères."` ; `"O'Frero, pizzas au feu de bois"` est visible ; `"Le four est allumé · jusqu'à 22 h"` est visible (heure fixée par `OFRERO_NOW`) ; `page.locator("[data-oven='lit']")` compte 1 élément.
- `test("the flames stay still for reduced motion")` : `page.emulateMedia({ reducedMotion: "reduce" })`, puis `/`. Le `getComputedStyle(...).animationIterationCount` du premier `.oven-flame` vaut `"1"`.
- `test("no horizontal scroll on the home page at 360 px")` : à 360 × 780, `document.documentElement.scrollWidth` vaut au plus 360.

Dans `e2e/account.spec.ts`, test « an account with 10 stamps gets a free pizza », juste après l'assertion « Ta pizza offerte t'attend » (qui vit sur `/compte`) : `page.goto("/")`, puis le titre de niveau 1 a pour texte `"Salut Inès, c'est les frères."`. L'enchaînement existant reprend ensuite (`addFromMenu` navigue tout seul).

- [ ] **Step 3: Vérifier qu'ils échouent**

Run: `npx vitest run --project unit src/domain/welcome.test.ts` puis `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts`
Expected: FAIL (module `./welcome` introuvable ; titre « La pizza de mémé » au lieu de « Salut, c'est les frères. »).

- [ ] **Step 4: Écrire `greeting` dans `src/domain/welcome.ts`**

Le prénom est rogné (`trim`) ; vide, il compte comme absent.

- [ ] **Step 5: Ajouter la police et les animations**

- `layout.tsx` : `Cabin_Sketch({ subsets: ["latin"], weight: "700", variable: "--font-cabin-sketch", display: "swap" })`, sa `variable` ajoutée à la classe de `<html>`.
- `globals.css`, dans `@theme inline` : `--font-sketch: var(--font-cabin-sketch), "Marker Felt", "Bradley Hand", cursive;`.
- `globals.css` : les animations de la maquette validée, renommées `oven-flicker` (1,6 s), `oven-glow` (2,4 s) et `oven-smoke` (4 s), avec les classes `.oven-flame` (`transform-box: fill-box; transform-origin: 50% 100%`, variantes `.oven-flame-b` 1,25 s décalée de -0,4 s et `.oven-flame-c` 1,9 s décalée de -0,9 s), `.oven-glow` et `.oven-smoke` (`stroke-dasharray: 6 9`). Valeurs des étapes : voir l'annexe. La règle `prefers-reduced-motion` existante les arrête ; ne pas en ajouter.

- [ ] **Step 6: Écrire `OvenSketch`**

- SVG `viewBox="0 -30 400 345"`, `aria-hidden`, `data-oven={lit ? "lit" : "out"}`. Tracé, filtre et dégradé : voir l'annexe.
- Les identifiants du filtre et du dégradé viennent de `useId()`, nettoyés avec `.replace(/[^a-zA-Z0-9_-]/g, "")` pour pouvoir servir dans `url(#…)`.
- Les traits du four passent deux fois sous le filtre de crayon : un trait plein, puis un second décalé de `translate(1.4 1)` à l'opacité 0,3.
- `lit` : lueur, flammes et fumée, hors du filtre. Éteint : braises et bûches, sans lueur ni fumée.

- [ ] **Step 7: Écrire `Welcome`**

- Composant client. L'état initial vient de `ovenStatus({ now: serverNow, hours, closures })`. Ensuite, on le recalcule toutes les 30 s avec `new Date(Date.now() + offset)`, où `offset = serverNow.getTime() - Date.now()` est mesuré une fois au montage, comme dans `Countdown`.
- Contenu, dans cet ordre :
  - la pastille : point `aria-hidden`, orange lumineux si `lit`, `bg-line-2` sinon, puis le libellé en `text-xs` au moins ;
  - le `<h1>` en `font-display` avec `greeting(firstName)` ;
  - l'accroche en `font-sketch text-ember` (environ 27 px sur téléphone, plus grande à partir de `md`) ;
  - `<OvenSketch lit={…} />`.
- Sous 768 px : le dessin est en `absolute`, à droite, en partie hors de l'écran (environ 15,5 rem de large, décalé de -4,5 rem), derrière le texte. La colonne de texte est assez étroite pour que le dessin ne croise pas ses lignes à 360 et 375 px.
- À partir de 768 px : deux colonnes, texte à gauche, dessin entier à droite (au plus 26 rem).
- `page.tsx` : ajoute `getClosures()` au `Promise.all`. Rends `<Welcome firstName={session?.user.name ?? null} hours={windows} closures={closures} serverNow={at} />` en premier enfant de `ProductSheetProvider`, avant `ReorderCard`.

- [ ] **Step 8: Vérifier qu'ils passent**

Run: `npx vitest run --project unit src/domain/welcome.test.ts` puis `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts e2e/account.spec.ts`
Expected: PASS. `e2e/guest-pickup.spec.ts` échoue encore sur son titre de niveau 1 ; c'est corrigé en Task 4.

- [ ] **Step 9: Vérifier à l'œil**

`npm run dev` avec `OFRERO_NOW=2026-11-19T20:59:30Z` : au bout d'au plus 60 s, la pastille passe de « Le four est allumé · jusqu'à 22 h » à « Four éteint · on rallume demain à 18 h » et les flammes laissent place aux braises, sans recharger. Puis, avec un compte local au prénom « Marie-Christine », à 360 et 375 px : le titre passe à la ligne, rien ne déborde, et le texte reste lisible devant le dessin.

- [ ] **Step 10: Commit** (si Sofian l'a autorisé)

```bash
git add src/domain/welcome.ts src/domain/welcome.test.ts src/components/home/OvenSketch.tsx src/components/home/Welcome.tsx src/app/layout.tsx src/app/globals.css "src/app/(site)/page.tsx" e2e/identite.spec.ts e2e/account.spec.ts
git commit -m "feat(site): the brothers welcome you next to a pencil-drawn oven"
```

---

### Task 4: Édition resserrée

**Files:**
- Modify: `src/components/home/EditionPoster.tsx`
- Modify: `e2e/guest-pickup.spec.ts` (première assertion), `e2e/identite.spec.ts`

**Interfaces:**
- Consumes: `Welcome` déjà en tête de l'accueil (Task 3).

- [ ] **Step 1: Écrire les tests**

- `e2e/guest-pickup.spec.ts`, premier test : remplace l'assertion du titre de niveau 1 par :
  - `getByRole("heading", { level: 1 })` a pour texte `"Salut, c'est les frères."` ;
  - `getByRole("heading", { level: 2, name: "La pizza de mémé" })` est visible.
- `e2e/identite.spec.ts` :
  - `test("the edition shows on the first phone screen")` : à 375 × 812, le titre de niveau 2 « La pizza de mémé » a un `boundingBox()` dont `y + height` vaut au plus 812 − 96 (la barre d'action du bas couvre le reste). `"En ce moment chez nous"` est visible.
  - `test("the edition still shows with the last order card")` : `addFromMenu(page, "Margarita", 1)` puis `checkoutPickupAtCounter(page, { firstName: "Noé", email: "noe@exemple.fr" })`. Ensuite, à 375 × 812, sur `/` : la région « Ta dernière commande » est visible, et le titre « La pizza de mémé » respecte la même limite.
  - `test("the edition name shows on the first desktop screen")` : à 1280 × 800, le titre de niveau 2 est `toBeInViewport()`.

- [ ] **Step 2: Vérifier qu'ils échouent**

Run: `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts e2e/guest-pickup.spec.ts`
Expected: FAIL (pas de titre de niveau 2, pas de sur-titre).

- [ ] **Step 3: Retoucher `EditionPoster`**

- `<h1 id="affiche-titre">` devient `<h2 id="affiche-titre">`.
- Au-dessus du sur-titre orange existant, ajoute « En ce moment chez nous » en `text-xs uppercase tracking-[0.18em] text-muted`.
- Sous 768 px :
  - le nom passe à environ 2,4 à 3 rem, avec la photo ronde d'environ 7 rem à sa droite, au lieu de 76vw qui déborde ;
  - la description, le prix et le compte à rebours restent ;
  - les boutons restent masqués (la barre du bas commande).
- À partir de 768 px : la mise en page actuelle, avec le nom plafonné pour que le titre tienne dans le premier écran à 1280 × 800.

- [ ] **Step 4: Vérifier qu'ils passent**

Run: `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts e2e/guest-pickup.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit** (si Sofian l'a autorisé)

```bash
git add src/components/home/EditionPoster.tsx e2e/guest-pickup.spec.ts e2e/identite.spec.ts
git commit -m "feat(site): the edition sits right under the welcome"
```

---

### Task 5: Le panier vide parle comme les frères

**Files:**
- Modify: `src/components/cart/CartSheet.tsx` (`description` de `Sheet` quand `count` vaut 0)
- Modify: `src/components/order/Checkout.tsx` (`<p className="text-muted-2">Ton panier est vide.</p>`)
- Modify: `e2e/identite.spec.ts`

- [ ] **Step 1: Écrire le test**

`test("an empty cart speaks like the brothers")` :
- sur `/`, `openCart(page)`, puis la boîte de dialogue « Ton panier » contient `"Rien pour l'instant. Choisis tes pizzas, on s'occupe du feu."` ;
- sur `/commande`, `"Ton panier est vide. Choisis tes pizzas, on s'occupe du feu."` est visible, ainsi que le lien « Voir la carte ».

- [ ] **Step 2: Vérifier qu'il échoue**

Run: `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts -g "empty cart"`
Expected: FAIL (ancien texte).

- [ ] **Step 3: Remplacer les deux textes** par ceux des Global Constraints.

- [ ] **Step 4: Vérifier qu'il passe**

Run: `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts -g "empty cart"`
Expected: PASS.

- [ ] **Step 5: Commit** (si Sofian l'a autorisé)

```bash
git add src/components/cart/CartSheet.tsx src/components/order/Checkout.tsx e2e/identite.spec.ts
git commit -m "feat(site): an empty cart speaks like the brothers"
```

---

### Task 6: Vérification d'ensemble

- [ ] **Step 1: Contrôles statiques et tests rapides**

Run: `npm run lint && npm run typecheck && npm run test:unit && npm run test:int`
Expected: tout passe.

- [ ] **Step 2: Suite de bout en bout complète**

Run: `E2E_PORT=3120 npx playwright test`
Expected: tout passe, y compris `e2e/responsive.spec.ts`.

- [ ] **Step 3: Passage à l'œil**

Dans le navigateur intégré, sur `npm run dev`, à 360, 375, 768 et 1280 px :
- l'accueil avec le four allumé (`OFRERO_NOW=2026-11-19T18:02:00Z`) puis éteint (`OFRERO_NOW=2026-11-19T09:00:00Z`), et connecté ;
- l'en-tête de `/carte`, `/editions`, `/commande` et `/compte` ;
- le panier vide et la commande vide.

Contrôle aussi que les flammes ondulent sans à-coups en émulation téléphone. Note ce qui reste à reprendre.

---

## Annexe : dessin et animations de la maquette validée

Source : la maquette « Le four à côté » (direction B), recopiée ici parce que le dossier des maquettes n'est pas versionné. Couleurs : trait `#f3e9d8` (`--fg`), bûches `#cbbfae`, flammes `#ff5a1f`, `#ff7a2f` et `#ffc46b`, fumée et braises éteintes `#a8998a`.

Filtre de crayon :

```xml
<filter id="{pencil}" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="wob"/>
  <feDisplacementMap in="SourceGraphic" in2="wob" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="w"/>
  <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="1" seed="9" result="grain"/>
  <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.5 0 0 0 1.55" result="mask"/>
  <feComposite in="w" in2="mask" operator="in"/>
</filter>
<radialGradient id="{glow}" cx="50%" cy="85%" r="60%">
  <stop offset="0" stop-color="#ff8a3d" stop-opacity=".75"/>
  <stop offset=".55" stop-color="#ff5a1f" stop-opacity=".25"/>
  <stop offset="1" stop-color="#ff5a1f" stop-opacity="0"/>
</radialGradient>
```

Traits du four (`fill="none"`, `stroke-linecap="round"`, `stroke-linejoin="round"`) :

```xml
<path d="M14 302 C 120 299, 280 305, 386 300" stroke-width="1.3" opacity=".6"/>
<path d="M62 222 L 64 300 M338 222 L 336 300" stroke-width="1.8"/>
<path d="M54 214 L 346 213 M56 222 L 344 222" stroke-width="1.7"/>
<path d="M64 246 L 136 246 M264 246 L 336 246 M64 272 L 137 272 M263 272 L 336 272" stroke-width="1.1" opacity=".55"/>
<path d="M100 222 L 100 246 M82 246 L 82 272 M118 246 L 118 272 M100 272 L 100 299 M300 222 L 300 246 M282 246 L 282 272 M318 246 L 318 272 M300 272 L 300 299" stroke-width="1.1" opacity=".55"/>
<path d="M138 300 L 138 262 C 138 246, 160 238, 200 238 C 240 238, 262 246, 262 262 L 262 300" stroke-width="1.7"/>
<!-- bûches : cercles r=11 (stroke 1.4) et r=4 (stroke 1, opacité .5) en (165,288) (188,288) (212,288) (235,288) (176,267) (200,267) (224,267) -->
<path d="M72 214 C 70 128, 136 74, 200 72 C 266 74, 330 128, 328 214" stroke-width="2.1"/>
<path d="M76 211 C 77 132, 139 79, 200 77 C 262 79, 324 132, 324 211" stroke-width="1" opacity=".35"/>
<path d="M96 168 C 112 158, 124 154, 134 155 M266 155 C 276 154, 290 158, 304 168 M112 120 C 126 110, 140 104, 152 102 M248 102 C 262 104, 276 110, 290 121" stroke-width="1" opacity=".4"/>
<path d="M290 112 l 10 -7 M298 126 l 12 -7 M305 141 l 12 -6 M310 156 l 12 -6 M314 172 l 11 -5 M316 188 l 11 -5 M318 203 l 9 -4" stroke-width="1.1" opacity=".55"/>
<path d="M96 118 l -7 -5 M88 134 l -8 -5 M83 150 l -8 -4" stroke-width="1" opacity=".35"/>
<path d="M124 214 L 124 174 C 124 132, 158 114, 200 114 C 242 114, 276 132, 276 174 L 276 214" stroke-width="1.9"/>
<path d="M142 214 L 142 178 C 142 146, 166 132, 200 132 C 234 132, 258 146, 258 178 L 258 214" stroke-width="1.9"/>
<path d="M124 192 L 142 192 M125 171 L 143 173 M130 151 L 147 158 M143 132 L 157 144 M162 120 L 172 136 M184 115 L 188 133 M200 114 L 200 132 M216 115 L 212 133 M238 120 L 228 136 M257 132 L 243 144 M270 151 L 253 158 M275 171 L 257 173 M276 192 L 258 192" stroke-width="1.2" opacity=".8"/>
<path d="M186 76 L 186 34 M214 76 L 214 34" stroke-width="1.9"/>
<path d="M179 34 L 221 34 M180 27 L 220 27 M179 27 L 179 34 M221 27 L 221 34" stroke-width="1.7"/>
<path d="M186 48 L 214 48 M186 62 L 214 62 M200 34 L 200 48 M193 48 L 193 62 M207 48 L 207 62" stroke-width="1" opacity=".5"/>
<path d="M356 270 L 323 112" stroke-width="1.6"/>
<path d="M352 270 L 319 113" stroke-width="1" opacity=".4"/>
<path d="M340 300 C 337 281, 347 268, 358 269 C 370 270, 376 287, 372 300" stroke-width="1.6"/>
```

Four allumé (hors filtre) :

```xml
<ellipse class="oven-glow" cx="200" cy="196" rx="70" ry="44" fill="url(#{glow})"/>
<path d="M158 212 L 240 205 M164 205 L 236 213" stroke="#cbbfae" stroke-width="2" stroke-linecap="round"/>
<path class="oven-flame" d="M168 210 C 160 194, 170 182, 175 168 C 180 182, 191 187, 186 210 Z" fill="#ff5a1f" fill-opacity=".35" stroke="#ff5a1f" stroke-width="1.6"/>
<path class="oven-flame oven-flame-b" d="M184 210 C 176 188, 191 170, 198 148 C 204 170, 222 186, 214 210 Z" fill="#ff7a2f" fill-opacity=".35" stroke="#ff7a2f" stroke-width="1.6"/>
<path class="oven-flame oven-flame-c" d="M209 210 C 205 193, 219 182, 226 168 C 232 185, 240 197, 232 210 Z" fill="#ff5a1f" fill-opacity=".35" stroke="#ff5a1f" stroke-width="1.6"/>
<path class="oven-flame oven-flame-b" d="M192 210 C 189 198, 196 189, 199 178 C 203 190, 210 198, 206 210 Z" fill="#ffc46b" fill-opacity=".5" stroke="#ffc46b" stroke-width="1.2"/>
<path class="oven-smoke" d="M200 22 C 190 10, 212 2, 202 -12 C 194 -22, 210 -28, 204 -30" fill="none" stroke="#a8998a" stroke-width="1.4"/>
<path class="oven-smoke oven-smoke-b" d="M206 22 C 216 10, 196 0, 208 -14" fill="none" stroke="#a8998a" stroke-width="1.2"/>
```

Four éteint (les traits du four à l'opacité 0,8) :

```xml
<path d="M150 211 L 250 211" stroke="#a8998a" stroke-width="1.2" opacity=".6"/>
<path d="M160 209 L 238 203 M166 203 L 234 210" stroke="#a8998a" stroke-width="2" stroke-linecap="round"/>
<circle cx="178" cy="206" r="1.8" fill="#ff5a1f"/><circle cx="196" cy="203" r="1.4" fill="#ff7a2f"/>
<circle cx="214" cy="207" r="2" fill="#ff5a1f"/><circle cx="226" cy="204" r="1.3" fill="#ffc46b"/>
<path d="M150 196 l 8 -6 M160 190 l 8 -6 M232 190 l 8 -6 M242 196 l 8 -6" stroke="#a8998a" stroke-width="1" opacity=".5"/>
```

Animations :

```css
@keyframes oven-flicker { 0%, 100% { transform: scaleY(1) skewX(0deg); } 25% { transform: scaleY(1.07) skewX(-2deg); } 55% { transform: scaleY(0.93) skewX(2deg); } 80% { transform: scaleY(1.04) skewX(-1deg); } }
@keyframes oven-glow { 0%, 100% { opacity: 0.85; } 50% { opacity: 1; } }
@keyframes oven-smoke { from { stroke-dashoffset: 0; opacity: 0; } 20% { opacity: 0.4; } to { stroke-dashoffset: -60; opacity: 0; } }
```

`.oven-smoke-b` est décalée de -2 s.
