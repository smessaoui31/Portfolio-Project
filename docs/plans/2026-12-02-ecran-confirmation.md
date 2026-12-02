# Écran de confirmation : la pizza entre au four (plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** après une nouvelle commande confirmée, un rideau plein écran montre la pizza posée au four d'un coup de pelle et « Bien reçue, <prénom> », puis le suivi arrive en fondu enchaîné ; une seule fois par commande sur l'appareil.

**Architecture:** une règle pure décide si le rideau joue (`src/domain/oven-intro.ts`) ; un cookie lu par le serveur au rendu de `/suivi/<jeton>` retient les commandes déjà animées (`src/lib/oven-intro-cookie.ts`), donc le rideau est rendu dès le premier affichage ou pas du tout. Le rideau (`src/components/order/OvenIntro.tsx`) est un composant client : Motion (`useAnimate`) joue une séquence ; les pièces SVG qui bougent (pelle, pizza, flammes) suivent des `MotionValue` rendues dans leur attribut `transform` (`src/lib/svg-transform.ts`), ce qui garde l'origine des transformations sous contrôle ; les pièces HTML (fond, texte, suivi) sont animées directement.

**Tech Stack:** Next.js 16.4.6 (App Router), React 19.3.1, Motion 14.14.0 (`motion/react`), Tailwind 4, Vitest 5.1 (projet `unit`), Playwright.

**Spec:** `docs/specs/2026-12-02-ecran-confirmation-design.md` (validée). Maquette de référence des temps : carte G1 de `mise-au-four-v3.html` dans le dossier de brainstorming de la session (hors dépôt) ; le tableau 7.4 de la spec suffit.

## Global Constraints

- Lire le guide Next 16 concerné dans `node_modules/next/dist/docs/` avant d'écrire du code Next (`AGENTS.md`). `cookies()` est asynchrone, lecture seule dans un Server Component.
- Pas de nouvelle dépendance. Motion depuis `motion/react`. Ressort de la pizza : `POP` de `src/components/motion/springs.ts`.
- Textes exacts : rideau « Bien reçue, {prénom} » et « Ta commande est validée, on s'en occupe. » ; bas du rideau « Touche pour passer » ; suivi « Bien reçue, {prénom}. Ta commande est validée, on s'en occupe. »
- Cookie : nom `ofrero_four`, chemin `/suivi`, `Max-Age` 30 jours (2 592 000 s), `SameSite=Lax`, `Secure` quand la page est en `https:`, 10 jetons au plus, les plus récents gardés.
- Rideau : `fixed inset-0`, `z-[60]` (au-dessus de l'en-tête `z-30`, de la barre d'actions `z-30` et des feuilles `z-50`, sous les effets du panier `z-[70]`), fond `bg-bg`, `aria-hidden`, attribut `data-oven-intro` pour les tests. Four large de `min(26rem, 80vw)`.
- Durée totale ≈ 3,5 s ; passer = sauter au fondu enchaîné, raccourci à ≈ 0,3 s ; animations réduites = image finale fixe 1,5 s puis fondu d'opacité 0,2 s.
- Le filtre crayon reste seul dans un calque SVG immobile ; rien de ce qui bouge n'est filtré. Seuls `transform` et `opacity` (et les attributs `cx`/`cy` des braises) bougent.
- Le four de l'accueil (`OvenSketch`) garde un rendu identique, pelle appuyée comprise.
- Commandes npm : `export PATH=/Users/sofian/.local/node/bin:$PATH` d'abord. `npm test` et Playwright partagent la base `ofrero_test_stripe` : jamais en même temps. Playwright : `E2E_PORT=3120`. Jamais `prisma migrate reset`.
- **Aucun commit** (règle de Sofian pour cette branche) : les étapes « Commit » habituelles sont remplacées par « laisser non commité ». Ne pas toucher aux fichiers de la session remboursements (liste dans la consigne de la session).

## Review Focus

1. Rechargement pendant l'animation : le rideau ne doit pas rejouer (cookie écrit au démarrage). Test : Task 5, `reloading during the intro does not replay it`.
2. JavaScript lent ou en échec : le rideau rendu par le serveur ne doit jamais bloquer le suivi. Test : Task 5, `without JavaScript the intro steps aside on its own`.
3. Paiement confirmé tard (« Paiement en cours » puis confirmation par l'interrogation toutes les 10 s) : le rideau joue à ce moment-là, en apparaissant en fondu, et la phrase du suivi n'apparaît qu'ensuite. Vérification manuelle : Task 7, étape 5.
4. Utilisateur au clavier : la première touche (Tab comprise) passe le rideau au lieu de déplacer le focus sous un écran couvert. Test : Task 5, `any key skips the intro`.
5. Cookie abîmé ou trafiqué : ignoré sans casser la page, et jamais renvoyé tel quel. Test : Task 2, `drops malformed entries`.

---

### Task 1: La règle « quand le rideau joue »

**Files:**
- Create: `src/domain/oven-intro.ts`
- Test: `src/domain/oven-intro.test.ts`

**Interfaces:**
- Produces:
  - `isConfirmedOrder(status: OrderStatus, paymentFailed: boolean): boolean` : vrai si `!paymentFailed` et statut hors `PENDING_PAYMENT`, `CANCELLED`, `FAILED`.
  - `shouldPlayOvenIntro(input: { fresh: boolean; status: OrderStatus; paymentFailed: boolean; seen: boolean }): boolean` : `fresh && isConfirmedOrder(...) && !seen`.
  - `OrderStatus` vient de `src/domain/types.ts`.

- [ ] **Step 1: Write the failing tests** (`import { expect, test } from "vitest"`, style de `oven.test.ts`)

```ts
const play = (over: Partial<Parameters<typeof shouldPlayOvenIntro>[0]> = {}) =>
  shouldPlayOvenIntro({ fresh: true, status: "RECEIVED", paymentFailed: false, seen: false, ...over });

test("a fresh confirmed order plays the intro", () => expect(play()).toBe(true));
test("a later visit does not", () => expect(play({ fresh: false })).toBe(false));
test("an order already welcomed on this device does not", () => expect(play({ seen: true })).toBe(false));
test("a payment still pending does not", () => expect(play({ status: "PENDING_PAYMENT" })).toBe(false));
test("a failed return from Stripe does not", () => expect(play({ paymentFailed: true })).toBe(false));
test.each(["CANCELLED", "FAILED"] as const)("a %s order does not", (status) => expect(play({ status })).toBe(false));
test.each(["RECEIVED", "IN_OVEN", "READY", "OUT_FOR_DELIVERY"] as const)("a %s order is confirmed", (status) =>
  expect(isConfirmedOrder(status, false)).toBe(true),
);
test("a pending payment is not confirmed", () => expect(isConfirmedOrder("PENDING_PAYMENT", false)).toBe(false));
```

- [ ] **Step 2: Run, expect FAIL** : `npx vitest run --project unit src/domain/oven-intro.test.ts` → module introuvable.
- [ ] **Step 3: Implement** les deux fonctions dans `src/domain/oven-intro.ts`, avec un commentaire d'une ligne chacune.
- [ ] **Step 4: Run, expect PASS** (même commande).
- [ ] **Step 5:** laisser non commité.

### Task 2: La mémoire « déjà vue » (cookie)

**Files:**
- Create: `src/lib/oven-intro-cookie.ts`
- Test: `src/lib/oven-intro-cookie.test.ts`

**Interfaces:**
- Produces:
  - `OVEN_INTRO_COOKIE = "ofrero_four"`, `OVEN_INTRO_KEEP = 10`, `OVEN_INTRO_MAX_AGE = 2_592_000`.
  - `parseSeenTokens(value: string | undefined): string[]` : jetons séparés par `.`, plus ancien d'abord ; garde seulement ceux qui respectent `/^[A-Za-z0-9_-]{16,64}$/`, sans doublon, au plus les `OVEN_INTRO_KEEP` derniers.
  - `addSeenToken(value: string | undefined, token: string): string` : nouvelle valeur du cookie, `token` placé en dernier (déplacé s'il y était déjà), plafonnée à `OVEN_INTRO_KEEP`.

- [ ] **Step 1: Write the failing tests**

```ts
const T = (n: number) => `tok${String(n).padStart(2, "0")}${"x".repeat(14)}`; // 19 caractères valides

test("an absent cookie remembers nothing", () => expect(parseSeenTokens(undefined)).toEqual([]));
test("reads tokens oldest first", () => expect(parseSeenTokens(`${T(1)}.${T(2)}`)).toEqual([T(1), T(2)]));
test("drops malformed entries", () =>
  expect(parseSeenTokens(`${T(1)}..<script>.short.${T(2)}`)).toEqual([T(1), T(2)]));
test("adds a token last", () => expect(addSeenToken(T(1), T(2))).toBe(`${T(1)}.${T(2)}`));
test("adding a known token moves it last without duplicate", () =>
  expect(addSeenToken(`${T(1)}.${T(2)}`, T(1))).toBe(`${T(2)}.${T(1)}`));
test("keeps the 10 most recent", () => {
  const full = Array.from({ length: 10 }, (_, i) => T(i)).join(".");
  expect(parseSeenTokens(addSeenToken(full, T(10)))).toEqual(Array.from({ length: 10 }, (_, i) => T(i + 1)));
});
test("a malformed cookie is rewritten clean", () => expect(addSeenToken("%%%.;", T(3))).toBe(T(3)));
```

- [ ] **Step 2: Run, expect FAIL** : `npx vitest run --project unit src/lib/oven-intro-cookie.test.ts`.
- [ ] **Step 3: Implement** dans `src/lib/oven-intro-cookie.ts` (fonctions pures, pas d'accès à `document`).
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5:** laisser non commité.

### Task 3: Une pose SVG en attribut `transform`

**Files:**
- Create: `src/lib/svg-transform.ts`
- Test: `src/lib/svg-transform.test.ts`

**Interfaces:**
- Produces:
  - `interface Pose { x: number; y: number; rotate?: number; skewX?: number; scaleX?: number; scaleY?: number }`
  - `svgTransform(pose: Pose): string` : `translate(x y) rotate(r) skewX(k) scale(sx sy)`, en omettant `rotate`, `skewX` et `scale` quand ils valent 0, 0 et 1×1 ; nombres arrondis à 2 décimales, sans zéros inutiles.

- [ ] **Step 1: Write the failing tests**

```ts
test("a bare position is a translation", () => expect(svgTransform({ x: 440, y: 320 })).toBe("translate(440 320)"));
test("the full pose, in order", () =>
  expect(svgTransform({ x: 204, y: 204, rotate: -14, skewX: 5, scaleX: 0.94, scaleY: 0.82 })).toBe(
    "translate(204 204) rotate(-14) skewX(5) scale(0.94 0.82)",
  ));
test("rounds to two decimals", () => expect(svgTransform({ x: 1.23456, y: -0.006, scaleX: 1.5, scaleY: 1.5 })).toBe("translate(1.23 -0.01) scale(1.5 1.5)"));
test("never writes a negative zero", () => expect(svgTransform({ x: -0.001, y: 0 })).toBe("translate(0 0)"));
```

- [ ] **Step 2: Run, expect FAIL** : `npx vitest run --project unit src/lib/svg-transform.test.ts`.
- [ ] **Step 3: Implement** dans `src/lib/svg-transform.ts`.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5:** laisser non commité.

### Task 4: Partager le dessin du four, accueil inchangé

**Files:**
- Create: `src/components/oven/parts.tsx`
- Modify: `src/components/home/OvenSketch.tsx` (tout le fichier : il garde `OvenSketch` et importe les pièces)

**Interfaces:**
- Produces (depuis `src/components/oven/parts.tsx`, sans `"use client"`, même tracé qu'aujourd'hui au caractère près) :
  - `OVEN_VIEW_BOX = "0 -30 400 345"`
  - `OvenLines({ peel = true }: { peel?: boolean })` : les traits du four ; `peel={false}` omet les trois tracés de la pelle appuyée (`M356 270 L 323 112`, `M352 270 L 319 113`, `M340 300 C 337 281 …`).
  - `Fire()` (bûches, flammes avec les classes `oven-flame*` existantes, fumée) et `Embers()`, inchangés.
  - `PencilFilter({ id }: { id: string })` : l'élément `<filter>` actuel.
  - `GlowGradient({ id }: { id: string })` : le `<radialGradient>` actuel.
  - `useOvenIds(): { pencil: string; glow: string }` : l'actuel `useId` nettoyé (`oven-pencil-…`, `oven-glow-…`).
- Consumes : rien.

- [ ] **Step 1:** noter le rendu actuel : `npx playwright test e2e/identite.spec.ts` (avec `E2E_PORT=3120`, rien d'autre en cours sur la base) doit passer avant le changement ; faire une capture de l'accueil à 1280 px sur le serveur 3010.
- [ ] **Step 2:** déplacer les pièces dans `parts.tsx` et recomposer `OvenSketch` avec elles (mêmes trois calques, mêmes attributs).
- [ ] **Step 3: Verify** : `npm run -s typecheck` sans erreur ; `E2E_PORT=3120 npx playwright test e2e/identite.spec.ts` passe ; nouvelle capture de l'accueil à 1280 px identique à l'œil à celle de l'étape 1 (four allumé, pelle appuyée présente).
- [ ] **Step 4:** laisser non commité.

### Task 5: Le rideau, son cycle de vie et le suivi

Le rideau complet sauf la chorégraphie du coup de pelle (Task 6) : ici la scène montre directement la pose finale (pizza dans le four), puis un simple fondu d'opacité ; Task 6 remplace ce fondu par la séquence G1.

**Files:**
- Create: `e2e/confirmation.spec.ts`
- Create: `src/components/order/PizzaPeel.tsx`
- Create: `src/components/order/OvenIntro.tsx`
- Modify: `src/components/order/TrackingView.tsx`
- Modify: `src/app/(site)/suivi/[token]/page.tsx`
- Modify: `src/app/globals.css` (bloc après les animations du four)

**Interfaces:**
- Consumes : Task 1 (`isConfirmedOrder`, `shouldPlayOvenIntro`), Task 2 (`OVEN_INTRO_COOKIE`, `OVEN_INTRO_MAX_AGE`, `parseSeenTokens`, `addSeenToken`), Task 3 (`Pose`, `svgTransform`), Task 4 (pièces du four).
- Produces :
  - `PizzaPeel.tsx` : `Pizza()` et `Peel()`, tracés centrés sur l'origine (pizza : ellipse 42 × 12,5, bord `--fg` 1,8 et second passage décalé de 0,8 à 30 % ; sauce `#ff5a1f` à 45 % ; trois taches de mozzarella crème ; trois feuilles `--ok` ; voile `#ff8a3d` marqué `data-part="tint"`, opacité 0 au départ) ; pelle : palette ellipse 50 × 15 centrée en (0, 4) avec second passage, manche de (36, 13) à (190, 128) et de (42, 9) à (196, 124). Valeurs de la maquette G1.
  - `OvenIntro(props: { token: string; firstName: string; content: RefObject<HTMLElement | null>; fadeIn: boolean; onDone: () => void })` dans `OvenIntro.tsx` (`"use client"`).
  - Poses exportées pour Task 6 : `PIZZA_START: Pose = { x: 440, y: 320, rotate: -14, scaleX: 1.55, scaleY: 1.55 }`, `PIZZA_END: Pose = { x: 204, y: 204, scaleX: 0.94, scaleY: 0.82 }`, `SETTLE_END: Pose = { x: -5, y: -2.5 }`.
  - `TrackingView` reçoit une prop `introSeen: boolean`.

Comportement de `OvenIntro` (Task 5) :
- Racine `<div data-oven-intro aria-hidden="true">` plein écran (voir Global Constraints), `onPointerDown` = passer ; écoute `keydown` sur `window` (toute touche, `preventDefault` pour que Tab ne déplace pas le focus) = passer.
- Au montage : écrit le cookie (`document.cookie`, valeur `addSeenToken(valeur actuelle, token)`, attributs de Global Constraints).
- Contenu centré : trois calques SVG en `OVEN_VIEW_BOX` (lueur + `ellipse` de surcroît `data-part="boost"` opacité 0 ; traits `OvenLines peel={false}` filtrés ; feu `Fire` + braises + pelle + pizza), puis le texte. Pièces mobiles dans des `<g>` dont l'attribut `transform` vient de `svgTransform` : pizza `<g data-part="pizza">` (approche) > `<g data-part="settle">` > `<g data-part="wobble">` ; pelle `<g data-part="pull">` > `<g data-part="peel">` (approche) ; flammes `<g transform="translate(200 210)"><g data-part="flare"><g transform="translate(-200 -210)">`. Cinq braises `<circle data-part="spark">` (positions et dérives de la maquette G1), opacité 0.
- Task 5 rend la pose finale (pizza en `PIZZA_END`, settle en `SETTLE_END`, pelle invisible, voile 0,4, texte visible), tient 1,5 s, puis anime l'opacité de la racine 1 → 0 en 0,2 s (Motion `useAnimate`) et appelle `onDone`. Passer : fondu immédiat. Si `fadeIn`, la racine apparaît d'abord en fondu (0,25 s).
- Filet sans JavaScript : la racine porte la classe `oven-intro-fallback` jusqu'à l'hydratation (motif `useSyncExternalStore(subscribeNoop, () => true, () => false)` déjà utilisé dans `TrackingView`). Dans `globals.css` : `@keyframes oven-intro-out { to { opacity: 0; visibility: hidden; } }` et `.oven-intro-fallback { animation: oven-intro-out 0.4s ease-in 5s forwards; }`.

Comportement de `TrackingView` :
- Envelopper tout le contenu actuel dans `<div ref={content}>`.
- `const confirmed = isConfirmedOrder(view.status, paymentFailed)` ; la phrase actuelle `Merci {view.firstName}, c'est dans le four bientôt.` devient `Bien reçue, {view.firstName}. Ta commande est validée, on s'en occupe.`, affichée si `fresh && confirmed`.
- `const [introDone, setIntroDone] = useState(false)` ; rendre `<OvenIntro token firstName={view.firstName} content fadeIn={initial.status === "PENDING_PAYMENT"} onDone={() => setIntroDone(true)} />` quand `!introDone && shouldPlayOvenIntro({ fresh, status: view.status, paymentFailed, seen: introSeen })`. Pas d'effet : l'état dérive du statut, donc la confirmation par l'interrogation fait jouer le rideau.

`page.tsx` : `const seen = parseSeenTokens((await cookies()).get(OVEN_INTRO_COOKIE)?.value).includes(token)` ; passer `introSeen={seen}`.

- [ ] **Step 1: Write the failing e2e tests** dans `e2e/confirmation.spec.ts` (`import { expect, test } from "./fixtures"`, helpers `addFromMenu`, `checkoutPickupAtCounter` de `./helpers`) :

```ts
const intro = (page: Page) => page.locator("[data-oven-intro]");
const SENTENCE = (name: string) => `Bien reçue, ${name}. Ta commande est validée, on s'en occupe.`;

test("a new order is welcomed by the oven, once", async ({ page }) => {
  await addFromMenu(page, "Margarita", 1);
  await checkoutPickupAtCounter(page, { firstName: "Inès", email: "ines@exemple.fr" });
  await expect(intro(page).getByText("Bien reçue, Inès", { exact: true })).toBeVisible();
  await expect(intro(page).getByText("Touche pour passer")).toBeVisible();
  await expect(intro(page)).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByText(SENTENCE("Inès"))).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  expect(await intro(page).count()).toBe(0);
  await expect(page.getByText(SENTENCE("Inès"))).toBeVisible();
});

test("reloading during the intro does not replay it", async ({ page }) => {
  /* commande au retrait (« Rayan ») ; dès que le rideau est visible : reload domcontentloaded ; count === 0 */
});

test("any key skips the intro", async ({ page }) => {
  /* commande (« Yanis ») ; rideau visible ; page.keyboard.press("Tab") ; toHaveCount(0, { timeout: 1_500 }) */
});

test("with reduced motion the intro holds still, then leaves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  /* commande (« Maya ») ; texte du rideau à opacité 1 tout de suite (toHaveCSS("opacity", "1") sur son conteneur) ;
     toHaveCount(0, { timeout: 2_500 }) */
});

test("without JavaScript the intro steps aside on its own", async ({ page, browser }) => {
  /* commande (« Noé ») avec JS ; récupérer l'URL du suivi ; nouveau contexte browser.newContext({ javaScriptEnabled: false })
     sans cookie ; goto même URL ; rideau présent ; toBeHidden({ timeout: 8_000 }) ; SENTENCE("Noé") visible */
});

test("an online payment is welcomed by the oven", async ({ page }) => {
  test.skip(process.env.E2E_STRIPE !== "1", "Needs real Stripe test keys, E2E_STRIPE=1 and `stripe listen`.");
  /* mêmes étapes que payDeliveryOnline de guest-delivery.spec.ts (prénom « Zoé », carte 4242…) ;
     URL /\/suivi\/.+paye=1/ ; texte « Bien reçue, Zoé » dans le rideau ; rideau parti ; « Livraison vers » visible */
});
```

- [ ] **Step 2: Run, expect FAIL** : `E2E_PORT=3120 npx playwright test e2e/confirmation.spec.ts` → les cinq premiers échouent (pas de `[data-oven-intro]`), le dernier est sauté.
- [ ] **Step 3: Implement** `PizzaPeel.tsx`, `OvenIntro.tsx` (pose finale, cycle de vie ci-dessus), le bloc CSS, `TrackingView` et `page.tsx`.
- [ ] **Step 4: Run, expect PASS** : même commande, 5 passent, 1 sauté. Puis `npm run -s typecheck` et `npm run -s lint`.
- [ ] **Step 5:** laisser non commité.

### Task 6: La chorégraphie G1 et le fondu enchaîné

**Files:**
- Modify: `src/components/order/OvenIntro.tsx`

**Interfaces:**
- Consumes : Task 5 (structure `data-part`, poses, `content`, `onDone`), `POP` de `src/components/motion/springs.ts`.
- Produces : rien de nouveau ; `OvenIntro` garde sa signature.

Remplacer, hors animations réduites (`useReducedMotion()` de `motion/react` vrai = comportement de Task 5 inchangé), la tenue fixe par une séquence `animate([...])` de `useAnimate`, avec les temps du tableau 7.4 de la spec :
- `MotionValue` (via `useMotionValue`) pour l'approche (partagée par pizza et pelle) : `x` 440 → 204 (0,15 s, 1,1 s, `ease: [0.2, 0.8, 0.25, 1]`), `y` 320 → 204 (même départ et durée, `ease: [0.5, 0, 0.3, 1]`), `scaleX` 1,55 → 0,94 et `scaleY` 1,55 → 0,82 (`ease: [0.2, 0.8, 0.25, 1]`), `rotate` [-14, 3, 0] (`times: [0, 0.6, 1]`, `easeInOut`) ; ondulation `skewX` [0, 5, -3.5, 2, -1, 0] (linéaire, 1,1 s) sur la pizza seule.
- Coup de pelle à 1,18 s, 0,5 s, `ease: [0.6, 0, 0.4, 1]` : retrait de la pelle `x` 0 → 270, `y` 0 → 125, `rotate` 0 → 9, opacité de `pull` 1 → 0 sur les 30 derniers pourcents.
- Pizza posée à 1,18 s : glisse `x` 0 → -6 → -5, `y` 0 → -3 → -2,5 (0,3 s) ; écrasement `scaleX` → 1,08 et `scaleY` → 0,86 en 0,12 s, puis retour à 1 avec `POP` ; voile `tint` 0 → 0,4 (1,2 s, 0,9 s).
- Feu à 1,25 s : `flare` `scaleX` [1, 1.1, 1] et `scaleY` [1, 1.38, 1] (0,9 s) ; `boost` opacité [0, 0.9, 0.35] (1,3 s) ; braises `cx`/`cy` vers leur dérive et opacité [0, 1, 0] (1,28 s, 1,1 s).
- Calque du four : opacité 0 → 1 et échelle 0,97 → 1 (0 → 0,5 s). Texte : opacité 0 → 1, `y` 10 → 0 (1,45 s, 0,6 s). « Touche pour passer » : opacité → 0 à 2,6 s (0,3 s).
- Étiquette `reveal` à 2,65 s : fond du rideau opacité → 0 et centre (four + texte) opacité → 0, échelle → 1,06 (0,7 s, `ease: [0.65, 0, 0.35, 1]`) ; `content.current` opacité [0, 1] et `y` [18, 0] à 2,75 s (0,8 s, `ease: [0.22, 1, 0.36, 1]`).
- Les groupes SVG suivent leurs `MotionValue` par `useMotionValueEvent(..., "change", ...)` qui pose `setAttribute("transform", svgTransform(...))` ; rendu initial = `PIZZA_START` et pelle au départ.
- Fin : `await` de la séquence (annulable au démontage) puis `onDone`. Passer : `timeline.seek("reveal")` puis `timeline.speed = 0.7 / 0.3` (`Timeline` de Motion 14.14 : `seek`, `speed`, `finished`, déclarés dans `node_modules/framer-motion/dist/index.d.ts`).
- Si `fadeIn` : le fond du rideau part de l'opacité 0 et monte à 1 en 0,25 s au début de la séquence.

- [ ] **Step 1: Run the e2e spec before the change** : `E2E_PORT=3120 npx playwright test e2e/confirmation.spec.ts` → 5 passent (garde-fou du cycle de vie).
- [ ] **Step 2: Implement** la séquence ci-dessus.
- [ ] **Step 3: Verify in the browser** (serveur 3010, onglet `/commande`, paiement au retrait, 375 px) : à vitesse 0,35 (`timeline.speed` temporaire, retiré ensuite), la pelle entre en courbe et se redresse, la pâte ondule, la pelle part d'un coup sec, la pizza glisse puis rebondit sur son propre centre (pas d'un coin), les flammes montent depuis leur base, le suivi monte pendant que le four s'efface, sans écran vide. Aucune erreur dans la console.
- [ ] **Step 4: Run** : `E2E_PORT=3120 npx playwright test e2e/confirmation.spec.ts` → 5 passent ; `npm run -s typecheck` ; `npm run -s lint`.
- [ ] **Step 5:** laisser non commité.

### Task 7: Vérification complète et rangement

**Files:**
- Delete: `.claude/launch.json` (en fin de tâche seulement)

- [ ] **Step 1:** `npm run -s lint` et `npm run -s typecheck` : aucune sortie d'erreur.
- [ ] **Step 2:** `npm test` : toutes les suites passent (ajout attendu : les tests des Tasks 1 à 3).
- [ ] **Step 3:** une fois `npm test` fini : `E2E_PORT=3120 npx playwright test` (suite complète) puis `E2E_PORT=3120 E2E_STRIPE=1 npx playwright test e2e/guest-delivery.spec.ts e2e/confirmation.spec.ts` (onglets `stripe listen` c7/c8 actifs) : tout passe. Si `e2e/account.spec.ts` « Garder mes tampons » devient lent ou fragile, y passer le rideau d'une touche (spec 7.9).
- [ ] **Step 4:** navigateur intégré, serveur 3010 : une commande en livraison payée avec la carte de test 4242 4242 4242 4242 (12/34, 123) et une commande au retrait, à 375 px et 1280 px ; l'accueil n'a pas changé. Animations réduites (le navigateur intégré ne sait pas les émuler) : petit script Playwright dans le dossier de travail de la session, `reducedMotion: "reduce"`, contre `http://localhost:3010`, qui passe une commande au retrait et capture le rideau à 0,3 s et 1,2 s (image fixe, pizza dans le four, texte affiché) puis le suivi à 2 s.
- [ ] **Step 5:** confirmation tardive : sur 3010, démarrer un paiement en ligne et l'abandonner sur la page de paiement (commande `PENDING_PAYMENT`) ; ouvrir `/suivi/<jeton>?paye=1` (« Paiement en cours ») ; passer cette seule commande en `RECEIVED` dans la base de développement `ofrero` (script `node --env-file=.env` avec `pg`, `UPDATE "Order" SET status = 'RECEIVED' WHERE "trackingToken" = $1`) ; dans les 10 s, le rideau apparaît en fondu, joue, puis la phrase « Bien reçue » s'affiche. Remettre la ligne en `CANCELLED` ensuite.
- [ ] **Step 6:** arrêter le serveur `ofrero-dev-stripe` (preview_stop) et le serveur de maquettes (`stop-server.sh`), supprimer `.claude/launch.json`.
- [ ] **Step 7:** laisser non commité ; noter l'état dans `stripe-paiement-remboursements.md` ou une note sœur du dossier de notes partagé.
