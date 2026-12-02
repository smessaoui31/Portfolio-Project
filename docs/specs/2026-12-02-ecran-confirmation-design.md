# Écran de confirmation : la pizza entre au four (design)

Date : 2026-12-02
Statut : validé par Sofian le 2026-12-02 (rideau plein écran, geste « coup de pelle » G1 et fondu enchaîné choisis sur maquettes animées ; construction avec Motion)

## 1. Intention

Juste après avoir validé sa commande, le client doit comprendre sans lire que **sa commande est validée et que les frères l'ont bien reçue**. L'image choisie par Sofian : une pizza qui entre dans le four à bois dessiné au crayon, puis la commande.

Aujourd'hui, après la commande, le client arrive sur le suivi (`/suivi/<jeton>`) :
- paiement en ligne : Stripe le renvoie sur `/suivi/<jeton>?paye=1` ; la page vérifie le paiement côté serveur (`confirmPaymentFromReturn`), puis affiche la commande, « Paiement en cours » si la banque n'a pas encore confirmé, ou « Paiement non abouti » ;
- paiement au retrait : la commande mène sur `/suivi/<jeton>?nouvelle=1` par navigation côté client ;
- dans les deux cas, une phrase « Merci Sam, c'est dans le four bientôt. » s'affiche au-dessus de la commande, y compris, à tort, pendant « Paiement en cours ».

Rien ne marque le moment où la commande est prise.

## 2. Objectifs

- Un court moment plein écran : le four au crayon allumé, la pizza posée dedans d'un coup de pelle, « Bien reçue, Sam », puis le suivi arrive en fondu enchaîné.
- Toute nouvelle commande y a droit, payée en ligne ou au retrait.
- Le texte dit la même chose que le dessin, et reste en haut du suivi après l'animation.
- Le mouvement est fluide sur un téléphone moyen.

## 3. Non-objectifs

- Changer le parcours de paiement, l'adresse de retour Stripe ou les étapes du suivi.
- Du son, une vibration, un bouton « rejouer ».
- Une animation aux visites suivantes du suivi.
- Changer le four de l'accueil (rendu identique).

## 4. Anti-objectifs (échec même si ça marche)

- Montrer « Bien reçue » ou la pizza au four alors que le paiement n'est pas confirmé, ou a échoué.
- Bloquer le client : animation trop longue, impossible à passer, ou qui revient à chaque rechargement.
- Une animation qui saccade sur téléphone (le dessin au crayon recalculé à chaque image).
- Cacher l'information aux lecteurs d'écran, ou faire bouger l'écran quand l'appareil demande moins d'animations.
- Le suivi qui apparaît une fraction de seconde puis se fait recouvrir par le rideau (ou l'inverse : le four qui clignote au rechargement).

## 5. Contraintes

- Next.js 16 (App Router, `searchParams` et `cookies()` asynchrones), React 19, Tailwind 4 avec les jetons de `src/app/globals.css`, Motion 14.14 (`motion/react`, `useAnimate` et ses séquences, ressorts de `src/components/motion/springs.ts`). Pas de nouvelle dépendance.
- `MotionConfig reducedMotion="user"` enveloppe déjà tout le site (`src/components/motion/MotionProvider.tsx`) ; `useAnimate` le respecte.
- Politique de sécurité du contenu avec nonce : pas de script en ligne ; styles en ligne permis.
- Le filtre « crayon » du four (`feTurbulence` + `feDisplacementMap`) est coûteux : il doit rester seul dans un calque SVG qui ne bouge pas, comme dans `OvenSketch` aujourd'hui.
- Textes en français, voix des frères (tutoiement).
- Tests : Vitest (`unit` dans `src/domain` et `src/lib`, environnement Node, pas de tests de composants) et Playwright.

## 6. Approches considérées

Trois mises en scène ont été montrées sur maquettes animées : **A. le rideau** (plein écran puis le suivi), **B. en tête du suivi** (le four en haut, la commande dessous), **C. le four se range** (plein écran puis le four rapetisse en haut du suivi). Sofian a choisi **A**, en demandant plus de fluidité.

Pour le passage au suivi, deux variantes : **A1. fondu enchaîné** (le four s'efface en avançant un peu pendant que la commande monte à sa place) et **A2. glissé vers le haut**. A1 retenu (aucune objection de Sofian, qui a ensuite pointé la mise au four).

Pour le geste, la première version glissait la pizza et la pelle d'un bloc, « rigide ». Deux gestes plus souples : **G1. le coup de pelle** (la pelle entre en se redressant, la pâte ondule, la pelle est retirée d'un coup sec, la pizza glisse sur sa lancée et se pose en s'écrasant un peu) et **G2. le saut** (la pizza saute de la pelle dans le four). Sofian a choisi **G1**.

Pour la construction :
- **CSS** (comme le four de l'accueil) : identique à la maquette, aucun calcul à chaque image, animations réduites gérées par la règle globale ; temps écrits en CSS.
- **Motion** (retenu par Sofian) : enchaînement écrit en TypeScript, vrais ressorts pour la pizza qui se pose, passage facile à couper ; calcul à chaque image et animations réduites à gérer explicitement.
- Vidéo ou Lottie : écartée (dépendance ou fichier en plus, perte du vrai dessin au crayon).

Les maquettes validées sont dans le dossier de travail de la session (`.superpowers/brainstorm/…/content/mise-au-four-v3.html`, carte G1) ; leurs temps servent de référence ci-dessous.

## 7. Décisions

### 7.1 Quand l'animation joue

Elle joue si toutes ces conditions sont vraies :
- la page est arrivée après une commande (`?nouvelle=1` ou `?paye=1`, le `fresh` actuel) ;
- la commande est confirmée : statut différent de `PENDING_PAYMENT`, `CANCELLED` et `FAILED`, et retour Stripe non échoué (`redirect_status=failed`) ;
- elle n'a pas déjà joué pour cette commande sur cet appareil.

Cette règle est une fonction pure dans `src/domain`, testée.

Si le paiement est encore « en cours » à l'arrivée et que la confirmation arrive pendant que la page est ouverte (le suivi interroge l'API toutes les 10 s), l'animation joue à ce moment-là.

### 7.2 Une seule fois par commande

- La mémoire « déjà vue » est un cookie (`ofrero_four`, chemin `/suivi`, 30 jours, `SameSite=Lax`) qui garde les jetons des 10 dernières commandes animées sur cet appareil. Le lire et l'enrichir sont des fonctions pures dans `src/lib`, testées (valeur absente, abîmée, doublon, plafond de 10).
- Le serveur lit le cookie au rendu de `/suivi/<jeton>` : il sait donc dès le premier affichage s'il faut le rideau. Pas de suivi qui clignote avant le rideau, pas de four qui clignote au rechargement.
- Le navigateur écrit le cookie dès que l'animation commence (un rechargement pendant l'animation ne la rejoue pas).
- Si le cookie ne peut pas être écrit, l'animation rejouera : sans gravité.

### 7.3 Le rideau

- Plein écran, par-dessus l'en-tête et la barre d'actions, fond `--bg`.
- Au centre : le four au crayon allumé (largeur environ `min(26rem, 80vw)`), puis « Bien reçue, Sam » en police d'affichage (Anton, capitales) et « Ta commande est validée, on s'en occupe. » en texte courant. Le prénom est celui de la commande.
- En bas, en petit : « Touche pour passer ».
- Le suivi est rendu dessous, normalement, dès le départ.
- Même texte pour une commande à l'avance (pour samedi, passée un mardi) : la pizza au four veut dire « reçue », pas « en cuisson », et le jour réel s'affiche dans le suivi juste après (« Livraison vers · samedi »). Proposition de Claude, que Sofian peut corriger.

### 7.4 L'enchaînement (G1 puis A1)

Environ 3,5 s en tout. Temps de référence de la maquette, à affiner à l'œil :

| Temps | Ce qui se passe |
|---|---|
| 0 → 0,5 s | Le four apparaît (fondu, très léger zoom avant). Les flammes ondulent déjà. |
| 0,15 → 1,25 s | La pelle chargée arrive d'en bas à droite vers la bouche du four, en courbe (horizontal et vertical avec des accélérations différentes). Elle rapetisse (elle s'éloigne) et s'aplatit un peu (perspective). Elle penche d'abord (-14°), dépasse un peu (+3°), puis se redresse. La pâte ondule pendant le trajet (oscillation amortie). |
| 1,18 → 1,7 s | Coup de pelle : la pelle est retirée d'un coup sec vers le bas à droite et s'efface. |
| 1,18 → 1,9 s | La pizza glisse encore de quelques unités sur sa lancée, s'écrase un peu puis reprend sa forme (ressort, type `POP`). Elle prend la lumière du feu (voile orange qui monte). |
| 1,25 → 2,3 s | Les flammes montent d'un coup puis retombent ; la lueur de la bouche s'intensifie puis se calme ; quelques braises s'envolent. |
| 1,45 → 2 s | Le texte monte et apparaît. |
| 2,65 → 3,35 s | Fondu enchaîné : le rideau s'efface en avançant légèrement (zoom 1,06) pendant que le suivi monte de quelques pixels et apparaît. Jamais d'écran vide. |

Fluidité :
- Trois calques SVG superposés, comme `OvenSketch` : la lueur, les traits au crayon (seul calque filtré, immobile), puis le feu, la pelle et la pizza. Rien de ce qui bouge n'est sous le filtre.
- La pelle et la pizza sont dessinées sans filtre, avec le « second passage » du trait (même tracé décalé et pâle) pour garder l'effet crayon.
- Seuls `transform` et `opacity` bougent.

### 7.5 Passer l'animation

Toucher ou cliquer n'importe où sur le rideau, ou appuyer sur n'importe quelle touche, saute au fondu enchaîné (raccourci à environ 0,3 s). Le rideau disparaît ensuite du DOM.

### 7.6 Animations réduites

Quand l'appareil demande moins d'animations : rien ne bouge. Le rideau montre directement l'image finale (la pizza dans le four allumé, flammes immobiles, texte affiché) pendant environ 1,5 s, puis un fondu d'opacité court (0,2 s) vers le suivi. Toucher ou une touche passe aussi.

### 7.7 Le dessin

- Les morceaux du four sont sortis de `src/components/home/OvenSketch.tsx` pour être partagés (traits du four, feu, filtre crayon), sans changer le rendu de l'accueil.
- Pendant l'animation, la pelle appuyée contre le four n'est pas dessinée : c'est elle que le pizzaiolo a en main. Le four de l'accueil la garde.
- Nouveaux tracés, dans le style de la maquette G1 : la pelle (palette ovale et long manche, trait `--fg`) et la pizza vue en perspective (bord crème, sauce tomate orange translucide, mozzarella crème, quelques feuilles de basilic vert `--ok`).

### 7.8 Accessibilité

- Le rideau est décoratif (`aria-hidden`) et n'attrape pas le focus.
- Le sens est porté par le texte du suivi, présent dans la page dès le départ : la phrase « Merci Sam, c'est dans le four bientôt. » devient **« Bien reçue, Sam. Ta commande est validée, on s'en occupe. »**
- Cette phrase ne s'affiche que pour une commande confirmée : plus pendant « Paiement en cours » (correction du défaut décrit en 1), ni pour une commande annulée ou échouée.

### 7.9 Ce qui ne change pas

- `/suivi/<jeton>?paye=1` et `?nouvelle=1` restent les adresses d'arrivée ; `e2e/guest-delivery.spec.ts` n'a pas à changer (« Livraison vers » reste dans la page, sous le rideau puis visible).
- La carte des tampons pour les invités, la notation, le détail et le bouton d'appel du suivi.
- Les tests de bout en bout existants qui cliquent dans le suivi juste après une commande (par exemple « Garder mes tampons » dans `e2e/account.spec.ts`) attendent la fin du rideau, Playwright patientant tant que l'élément est recouvert. S'ils deviennent fragiles, ils passent le rideau d'une touche.

## 8. Vérification

- Tests unitaires :
  - la règle « quand l'animation joue » (7.1) : chaque condition seule, statut par statut, retour Stripe échoué, déjà vue ;
  - la mémoire « déjà vue » (7.2) : lecture d'un cookie absent, abîmé ou plein, ajout sans doublon, plafond de 10, ordre (les plus récentes gardées).
- Tests de bout en bout, nouveau fichier `e2e/confirmation.spec.ts` :
  - commande payée au retrait : le rideau montre « Bien reçue, <prénom> », puis disparaît ; le suivi montre la phrase ; un rechargement ne remontre pas le rideau ;
  - une touche fait disparaître le rideau tout de suite ;
  - animations réduites (`reducedMotion: "reduce"`) : le rideau apparaît puis disparaît en moins de 2,5 s ;
  - paiement en ligne (avec `E2E_STRIPE=1`) : le rideau apparaît après le retour de Stripe.
- `npm run -s lint`, `npm run -s typecheck`, `npm test`, puis la suite Playwright complète sur la base de test de ce dossier (`E2E_PORT=3120`, pas en même temps que `npm test`), dont `E2E_STRIPE=1 … e2e/guest-delivery.spec.ts`.
- Passage à l'œil sur le serveur de développement (port 3010) : une vraie commande payée avec la carte de test, une commande payée au retrait, à 375 px et 1280 px, puis avec les animations réduites. Accueil inchangé.

## 9. Laissé au builder

- Le découpage en composants, leurs noms et la manière exacte de partager les morceaux du four.
- Les tracés exacts de la pelle et de la pizza, tant qu'ils restent fidèles à la maquette G1.
- Les courbes d'accélération et les réglages fins des ressorts, et les temps à quelques centièmes près, tant que l'ensemble reste autour de 3,5 s et fidèle à la maquette.
- Le nom exact du cookie et la forme de sa valeur.
- Les classes Tailwind et les tailles fines du rideau.
