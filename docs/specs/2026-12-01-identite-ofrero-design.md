# Identité O'Frero : « Le comptoir » et le four au crayon (design)

Date : 2026-12-01
Statut : validé par Sofian le 2026-12-01 (direction B « Le comptoir », four « à côté » et police Cabin Sketch choisis sur maquettes)

## 1. Intention

Sofian trouve que le site ne fait pas sentir qu'on commande chez O'Frero. Pour lui, O'Frero, c'est une pizzeria locale, proche de ses clients, avec un four à bois tenu par deux frères.

Aujourd'hui :
- le nom n'apparaît en grand que dans le pied de page ;
- le logo de l'en-tête fait 36 px de haut, donc ses lettres « O'FRERO » font environ 6 px : illisibles sur téléphone ;
- l'accueil s'ouvre sur la pizza de l'édition, sans dire chez qui on est ;
- la carte, le panier, la commande et le suivi ne portent que ce petit logo.

Il n'y a pas de photo de la boutique, du four ou des frères, et il n'y en aura pas pour l'instant. L'identité passe donc par quatre choses : le logo rendu lisible, un four dessiné au crayon, la voix des frères, et une information vraie, l'état du four.

## 2. Objectifs

- Le nom O'FRERO lisible en haut de chaque page client, sur téléphone compris.
- L'accueil s'ouvre sur les frères qui t'accueillent, à côté d'un four dessiné au crayon qui suit l'état réel du four (allumé ou éteint selon les horaires et les fermetures).
- L'édition reste visible dans le premier écran du téléphone (375 × 812), sous l'accueil : au moins son nom, avec ou sans « Ta dernière commande ».
- Les frères parlent quand le panier est vide, en « on ».
- Un client connecté est accueilli par son prénom.

## 3. Non-objectifs

- Des photos.
- Changer les couleurs, les polices ou les animations existantes.
- Le badge rond comme décor répété partout (direction C écartée).
- Le four au crayon ailleurs que sur l'accueil.
- Les e-mails, l'admin, le ticket, la page livreur.
- Retoucher la page `/carte` ou le tunnel de commande au-delà des textes cités ici.
- Changer les horaires ou la prise de commande hors service : la précommande pour le prochain service reste comme aujourd'hui.

## 4. Anti-objectifs (échec même si ça marche)

- Ralentir la commande ou y ajouter une étape.
- Faire sortir l'édition du premier écran sur téléphone.
- Un état du four faux : dire « allumé » quand c'est fermé, oublier une fermeture exceptionnelle, se tromper d'heure au changement d'heure.
- Un texte qui promet « le four est chaud » quand il ne l'est pas.
- Un ton de mascotte ou de plateforme : les frères parlent simplement, en tutoyant, sans emoji.
- Un dessin qui rend le texte difficile à lire, ou une animation qui saccade sur un téléphone moyen.

## 5. Contraintes

- Next.js 16, React 19, Tailwind 4 avec les jetons de `src/app/globals.css`, Motion 14 (`motion/react`, ressorts de `src/components/motion/springs.ts`). Pas de nouvelle dépendance.
- Politique de sécurité du contenu avec nonce (`src/lib/security-headers.ts`) : pas de script en ligne ; styles en ligne permis. Le dessin est un SVG rendu par React, animé en CSS.
- Polices Anton et Inter par `next/font/google`.
- Heure de Paris : fonctions de `src/lib/time.ts`. Horaires : `ServiceWindow` (jour 1 à 7, `opensAt` et `closesAt` en « HH:MM », sans service qui passe minuit, comme le suppose déjà `src/domain/slots.ts`). Fermetures : `Closure` (date « AAAA-MM-JJ »). Lecture par `getServiceWindows()` et `getClosures()` de `src/server/settings.ts`. Heure courante par `now()` de `src/lib/clock.ts` (fixée par `OFRERO_NOW` dans les tests).
- Ordre de passage : le travail de la session « Refonte responsive » (`docs/specs/2026-12-01-responsive-design.md`, branche `claude/refonte-responsive-46fe09`) passe d'abord. Ce travail-ci part de `main` après sa fusion et respecte ses règles : cibles d'au moins 44 px sur les pages client, aucun texte sous 12 px, aucune page plus large que l'écran. Son test `e2e/responsive.spec.ts` doit rester vert et couvre les nouveaux éléments.
- Les tests de bout en bout sélectionnent par rôle et par libellé. `e2e/guest-pickup.spec.ts` attend aujourd'hui un titre de niveau 1 « La pizza de mémé » sur l'accueil : il change (voir 7.2).

## 6. Approches considérées

Trois directions ont été montrées en maquette sur téléphone :

- **A. L'enseigne.** On garde l'accueil actuel, on rend le logo lisible et on ajoute une fine bande « Deux frères · four à bois · Toulouse » sous l'en-tête. Le plus léger, mais la marque reste en marge. Écartée.
- **B. Le comptoir (retenue).** L'accueil s'ouvre sur « Salut, c'est les frères » avec l'état réel du four ; l'édition suit juste dessous. Retenue parce qu'elle porte « proche de ses clients » avec une vraie information plutôt qu'avec du décor.
- **C. Le badge.** La pizza du moment posée au cœur du badge O'Frero, et les étoiles et filets du logo en séparateurs sur tout le site. Le plus marquant, mais décoratif, et il touche le plus de pages. Écartée.

Sofian a ensuite demandé un four dessiné au crayon. Deux placements ont été montrés : le four en tête, au-dessus du « Salut », ou le four à côté, à droite du « Salut » et coupé par le bord de l'écran. Il a choisi **le four à côté**.

Pour l'accroche sous le « Salut », neuf polices ont été montrées : Caveat, Yellowtail, Fraunces italique, Amatic SC, Cabin Sketch, Permanent Marker, Reenie Beanie, Special Elite et Satisfy. Il a choisi **Cabin Sketch**, dont les lettres hachurées vont avec le four dessiné. Il a écarté la signature « — Les frères O'Frero » proposée sur le suivi et sous le mot des frères. À la relecture du site, il a finalement retiré l'accroche, qui « faisait tache » sous le titre : il ne reste que le titre et le four, et Cabin Sketch n'est plus chargée.

## 7. Décisions

### 7.1 En-tête : la bande du logo

- Nouvelle image `public/logo-bandeau.png` : la bande centrale du logo (deux étoiles, doubles filets, « O'FRERO »), blanche sur fond transparent, tirée de `public/logo.png` (lignes 895 à 1585 de l'original 3508 × 2480), sans les amorces d'arcs aux quatre coins. Rapport d'environ 5 pour 1.
- L'en-tête (`src/components/site/Header.tsx`) affiche cette bande à la place du badge rond : 28 px de haut sur téléphone (environ 140 px de large, lettres d'environ 17 px), 32 px à partir de 768 px. La hauteur de l'en-tête et le nom accessible du lien (« O'Frero Pizza, accueil ») ne changent pas.
- L'en-tête ne déborde pas dès 360 px de large, avec les icônes à 44 px de la session responsive. Si la place manque, la bande rétrécit (choix de Claude).
- Pied de page (`src/components/site/Footer.tsx`) : le badge rond complet, avec « Pizza au feu de bois », s'affiche au-dessus du nom. C'est le seul endroit où il a la place (choix de Claude).

### 7.2 Accueil : le comptoir

Ordre du haut de l'accueil (`src/app/(site)/page.tsx`) :

1. **Bloc d'accueil** (nouveau composant) :
   - la pastille d'état du four (7.3) ;
   - le titre de niveau 1, en Anton : « Salut, c'est les frères. » ; pour un client connecté : « Salut {prénom}, c'est les frères. », le prénom étant `user.name` (le champ « Prénom » de l'inscription), sans prénom si le champ est vide (choix de Claude) ;
   - le four au crayon (7.4).
   - Le four est grand et « fondu » dans le fond (demande de Sofian après une première version jugée pas assez marquante) : ses bords s'effacent dans le noir par un masque en dégradé radial, et le texte passe devant sa partie gauche, déjà effacée. Le feu, au centre, reste vif.
   - Sur téléphone, il occupe la droite du bloc et sort de l'écran (environ 25 rem de large) ; à partir de 768 px, il est centré verticalement à droite (32 rem, puis 42 rem à partir de 1024 px), sans agrandir la section, pour que l'édition reste dans le premier écran.
2. **« Ta dernière commande »** (`ReorderCard`, existant), quand il y en a une : juste sous l'accueil, au lieu de tout en haut (choix de Claude : pour un habitué, c'est le geste le plus proche du comptoir, et l'accueil doit rester la première chose vue).
3. **L'édition** (`src/components/home/EditionPoster.tsx`, retravaillé) :
   - sur-titre « En ce moment chez nous », puis « Édition n°01 · Nov – Déc » (ou « La favorite des frères » entre deux éditions) ;
   - le nom de la pizza devient un titre de niveau 2 (l'identifiant `affiche-titre` reste) ;
   - sur téléphone, en format resserré : nom, photo ronde d'environ 110 px à droite, description, prix et compte à rebours. « Commander » reste dans la barre du bas (`HomeActionBar`, inchangée) ;
   - à partir de 768 px : la mise en page actuelle de l'affiche (photo qui tourne, compte à rebours, « Commander » et « Appeler »), resserrée pour que le nom de la pizza apparaisse dans le premier écran à 1280 × 800 (choix de Claude) ;
   - sans pizza à mettre en avant, le bloc disparaît et l'accueil reste.
4. **« Le mot des frères »** : inchangé.
5. Le reste de la page ne change pas.

### 7.3 État du four

Fonction pure dans `src/domain/oven.ts`, qui prend `{ now, hours, closures }` et renvoie un état. Les heures sont celles de Paris. Un service est ouvert de `opensAt` inclus à `closesAt` exclu. On cherche le prochain service sur 7 jours, comme `computeSlots`.

| Situation | Texte de la pastille | Dessin |
|---|---|---|
| Dans un service aujourd'hui | Le four est allumé · jusqu'à 22 h | flammes |
| Avant le premier service du jour | On allume le four à 18 h | braises |
| Entre deux services du jour | Le four se repose · on rallume à 18 h | braises |
| Prochain service demain | Four éteint · on rallume demain à 18 h | braises |
| Prochain service dans 2 à 6 jours | Four éteint · on rallume samedi à 12 h | braises |
| Fermeture exceptionnelle aujourd'hui | Fermé aujourd'hui · on rallume demain à 18 h (ou le jour suivant) | braises |
| Aucun service dans les 7 jours | Four éteint pour le moment | braises |

- Une fermeture exceptionnelle aujourd'hui l'emporte sur les autres lignes du jour, même pendant les heures de service. Les jours fermés sont sautés dans la recherche du prochain service.
- Format des heures : « 18 h », « 12 h 30 », « 22 h ».
- La pastille est du texte (au moins 12 px), avec un point orange lumineux quand le four est allumé, terne sinon.
- L'état est calculé côté serveur à l'affichage, puis recalculé chaque minute dans le navigateur avec les mêmes horaires et fermetures, à partir de l'heure du serveur (même principe que le compte à rebours). Une page laissée ouverte passe d'« allumé » à « éteint » à l'heure de fermeture.

### 7.4 Le four au crayon

- Un SVG dessiné en code (nouveau composant), d'après la maquette validée : four voûté en briques, arche de la bouche, cheminée, socle avec réserve de bûches, pelle appuyée à droite.
- Trait crème (`--fg`) avec un effet de crayon : léger tremblé et grain de mine, par un filtre SVG ; un second passage du trait, décalé et plus pâle, comme un croquis repassé.
- Four allumé : flammes orange qui ondulent doucement, lueur dans la bouche, fumée qui monte de la cheminée. Four éteint : quelques braises, pas de lueur, pas de fumée.
- Animations en CSS (dans `globals.css`), sur `transform` et `opacity` seulement. Les parties animées ne sont pas sous le filtre de crayon, pour rester fluides sur téléphone. Tout s'arrête quand l'appareil demande moins d'animations (la règle globale existante s'en charge).
- Le dessin est décoratif (`aria-hidden`) : l'état du four est dit par le texte de la pastille.
- Les identifiants internes du SVG (filtre, dégradé) sont uniques par rendu.

### 7.5 La voix des frères

Textes proposés, que Sofian peut reformuler à la relecture :

- Panier vide (`src/components/cart/CartSheet.tsx`), au lieu de « Il est vide pour l'instant. » : « Rien pour l'instant. Choisis tes pizzas, on s'occupe du feu. »
- Commande avec un panier vide (`src/components/order/Checkout.tsx`), au lieu de « Ton panier est vide. » : « Ton panier est vide. Choisis tes pizzas, on s'occupe du feu. », avec le bouton « Voir la carte » existant. Le message d'erreur serveur `EMPTY` de `src/server/orders.ts` ne change pas.
- Pas de signature : le suivi et « Le mot des frères » ne changent pas.

### 7.6 Police d'accroche

Retirée avec l'accroche (voir 6) : pas de police supplémentaire.

## 8. Vérification

- Tests unitaires `src/domain/oven.test.ts` : chaque ligne du tableau 7.3 ; bornes d'ouverture et de fermeture ; fermeture exceptionnelle aujourd'hui et demain ; aucun service sur 7 jours ; journées de changement d'heure (fin mars, fin octobre) ; format « 12 h 30 ».
- Tests de bout en bout :
  - `e2e/guest-pickup.spec.ts` adapté : titre de niveau 1 « Salut, c'est les frères. », titre de niveau 2 « La pizza de mémé » ;
  - nouveau test de l'accueil : la bande du logo est présente dans le lien d'accueil ; la pastille dit « Le four est allumé · jusqu'à 22 h » à l'heure fixée par `OFRERO_NOW` (jeudi 19 h 02, heure de Paris) ; un client connecté voit son prénom ;
  - pas d'accroche sous le titre ;
  - panier vide et commande vide montrent les nouveaux textes.
- `e2e/responsive.spec.ts` (de la session responsive) vert, et suite Playwright complète verte, lancée avec sa propre base de test et `E2E_PORT=3120`.
- Passage à l'œil dans le navigateur à 360, 375, 768 et 1280 px : accueil (four allumé et éteint), en-tête de chaque page client, panier vide, commande vide. Animation fluide sur l'émulation téléphone.

## 9. Laissé au builder

- Les classes Tailwind exactes, les tailles et positions fines du dessin et du bloc d'accueil.
- Le découpage en composants et leurs noms.
- La façon de découper et nettoyer l'image de la bande du logo.
- Le tracé exact du SVG, tant qu'il reste fidèle à la maquette validée.
- La mise en page exacte de l'édition à partir de 768 px.
