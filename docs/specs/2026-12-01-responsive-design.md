# Responsive : corrections ciblées (design)

Date : 2026-12-01
Statut : validé par Sofian le 2026-12-01

## 1. Intention

Sofian a scanné le QR code d'un ticket de livraison avec son iPhone 17 Pro Max : la page s'affichait « pas du tout responsive ». Vérification faite, la page livreur actuelle (`/livreur/[token]`), servie en production sur le Wi-Fi, s'affiche bien sur ce même iPhone. Ce qu'il a vu venait de l'état du serveur au moment du scan, pas de la mise en page.

L'état des lieux (toutes les pages client et admin, plus la page livreur, à 375, 768 et 1280 px) a trouvé une seule page cassée et une série de petits défauts :

- l'accueil déborde en largeur sur téléphone et tablette : la rangée de catégories de l'aperçu « La carte » sort de l'écran, et à 768 px l'aperçu en 3 colonnes écrase les descriptions à deux lettres par ligne ;
- sur tablette, la barre « Commander » du bas disparaît dès 768 px ; le panier n'est plus accessible que par la petite icône du haut ;
- environ 37 types d'éléments à toucher font moins de 44 px (pastilles de catégories à 34 px, icônes du haut à 40 px, liens du pied de page à 17-20 px, lien « Suivi » du compte, contrôles des pages catalogue de l'admin) ;
- une dizaine de textes font 10 ou 11 px (étapes du suivi, compte à rebours, pastille du panier) ;
- l'admin sur téléphone a un bandeau de 13 rubriques qu'il faut faire défiler.

On corrige ces défauts et on les verrouille par un test automatique, pour qu'ils ne reviennent pas.

## 2. Objectifs

- Aucune page plus large que l'écran, à 375, 768 et 1280 px, côté client comme côté admin.
- L'aperçu « La carte » de l'accueil lisible à toutes les largeurs.
- La barre d'action du bas présente sur téléphone et tablette, jusqu'à 1023 px.
- Tout élément à toucher mesure au moins 44 × 44 px : sur les pages client à toutes les largeurs, sur l'admin en dessous de 768 px.
- Aucun texte sous 12 px, sur tout le site.
- Sur téléphone, l'admin a un bouton « Menu » qui ouvre la liste des rubriques.
- Un test de bout en bout qui vérifie tout ce qui précède.

## 3. Non-objectifs

- De nouvelles mises en page pour grand écran (panier toujours visible à côté de la carte, commande en deux colonnes, page compte rééquilibrée) : option écartée par Sofian.
- Le tableau de service : la cuisine a un moniteur de PC, et le tableau est lisible dès 1366 px de large. On n'y touche pas.
- Le ticket imprimable : il reste en 80 mm et hors des règles responsive.
- La page livreur : elle s'affiche déjà bien.
- Le style : couleurs, polices, titres et animations restent les mêmes.
- Des comparaisons de captures d'écran (instables avec le compte à rebours, les dates et les polices).

## 4. Anti-objectifs (échec même si ça marche)

- Casser un parcours existant : commande, paiement, suivi, compte, tableau de service, impression.
- Rendre l'admin sur ordinateur plus lourd : les contrôles denses ne grossissent qu'en dessous de 768 px.
- Masquer le panier, une action de commande ou une information de prix pour gagner de la place.
- Un test responsive qui échoue au hasard, ou qu'on contourne en ajoutant des exceptions au fil de l'eau.

## 5. Contraintes

- Next.js 16.4, Tailwind 4.3 avec les jetons de `src/app/globals.css`, classes écrites mobile d'abord. Pas de nouvelle dépendance.
- Le ticket `src/app/admin/commandes/[id]/ticket/page.tsx` n'est pas modifié.
- Les tests existants sélectionnent par rôle et par libellé : les noms accessibles des boutons et des liens ne changent pas (sauf le nouveau bouton « Menu »).
- La base `ofrero_test` et le port 3100 sont partagés entre sessions : lancer Playwright seulement quand le port 3100 est libre.

## 6. Approches considérées

- **A. Corrections là où naît le défaut, plus un test responsive automatique (retenue).** Chaque défaut est corrigé dans le composant qui le produit ; un défaut répété (pastilles, liens du pied de page) est corrigé une fois dans le composant partagé. Un nouveau `e2e/responsive.spec.ts` vérifie largeur, tailles de cible et tailles de texte. Retenue parce qu'elle ne touche que ce qui est fautif et qu'elle empêche les régressions.
- **B. Règles globales dans la feuille de style** (par exemple « tout lien et tout bouton fait au moins 44 px sur écran tactile »). Moins de fichiers modifiés, mais la règle frappe aussi les liens dans le texte, les pastilles serrées, les tableaux de l'admin et le ticket, avec des effets difficiles à prévoir. Écartée.
- **C. Comparaisons de captures d'écran aux trois largeurs.** Attrapent toute dérive visuelle, mais échouent sans raison (compte à rebours, dates, rendu des polices) et demandent beaucoup d'entretien. Écartée.

## 7. Décisions

### Site client

- **Aperçu « La carte » de l'accueil** (`src/components/home/MenuPreview.tsx`) : la rangée de catégories défile dans sa propre bande au lieu d'élargir la page, comme sur `/carte`. La grille de produits passe à 1 colonne sous 768 px, 2 colonnes de 768 à 1023 px, 3 colonnes à partir de 1024 px.
- **Barre d'action du bas** (`src/components/site/ActionBar.tsx`, et l'espace réservé `.pb-action-bar` de `globals.css`) : affichée jusqu'à 1023 px au lieu de 767 px. Choix de Claude : c'est l'action principale, et sur tablette on tient l'écran à la main.
- **Tailles de cible** (choix de Claude) : 44 × 44 px au minimum pour les icônes et liens de l'en-tête, les pastilles de catégories (accueil et `/carte`), les boutons « + » de la carte, le sélecteur de quantité et « Retirer » du panier, les lignes d'options de la fiche produit, les liens du pied de page, le lien « Suivi » et les boutons du compte, et le retour « ← À emporter » de la commande. L'allure reste la même : on agrandit la zone de toucher (marges internes, hauteur minimale) plutôt que le dessin.
- **Textes** : les tailles de 10 et 11 px passent à 12 px (étapes et sur-titre du suivi, « Disparaît dans », « J+19 / 61 », « Le mot des frères », pastille du nombre d'articles du panier, cartes de l'accueil qui en utilisent).

### Admin

- **Navigation sur téléphone** (`src/components/admin/AdminNav.tsx`) : sous 768 px, une barre avec le logo, « Admin » et un bouton « Menu » qui ouvre le panneau du bas existant (`src/components/ui/Sheet.tsx`) avec les 13 rubriques et « Voir le site ». La rubrique ouverte reste marquée. À partir de 768 px, la colonne de gauche ne change pas. Choix de Claude.
- **Contrôles denses** (pages catalogue, liste des commandes, fiche commande, carte du tableau de service, filtres) : 44 px au minimum sous 768 px, taille actuelle au-dessus.

### Exceptions admises par le test

- Les liens au fil d'un texte (critère « inline » des règles d'accessibilité WCAG).
- Le lien d'évitement « Aller au contenu », invisible tant qu'il n'a pas le focus.
- Le texte dessiné dans une illustration SVG (« OFFERTE » sur la carte de fidélité), dont la taille affichée suit l'illustration.
- Une case à cocher ou un bouton radio se mesure par son libellé cliquable, pas par la case seule.

## 8. Vérification

- Nouveau test `e2e/responsive.spec.ts` :
  - pages client (accueil, carte, éditions, suivi, connexion, compte, commande, avec la fiche produit et le panier ouverts) : aucune largeur excédentaire à 375, 768 et 1280 px ; cibles et textes conformes à 375 et 768 px ;
  - pages admin (tableau de bord, commandes, fiche commande, produits, une fiche produit, choix, suppléments, horaires) : aucune largeur excédentaire à 375 et 1280 px ; cibles et textes conformes à 375 px ; le bouton « Menu » ouvre la liste et mène à une rubrique ;
  - avec un article dans le panier, la barre « Commander » est visible à 768 px et absente à 1280 px.
  - La largeur se mesure sans l'émulation « mobile » de Chromium, qui élargit la fenêtre au contenu et cachait le débordement de l'accueil lors de l'état des lieux.
- Tests unitaires et d'intégration existants : toujours verts.
- Suite Playwright complète verte, puis un passage à l'œil aux trois largeurs dans le navigateur intégré.

## 9. Laissé au builder

- Les classes Tailwind exactes, et l'éventuelle extraction d'un composant de pastille partagé entre l'accueil et `/carte`.
- La disposition exacte du panneau « Menu » de l'admin.
- La liste précise des contrôles admin à agrandir, établie par le test responsive.
- Si un parcours e2e existant dépend d'un détail de mise en page modifié ici, l'adapter sans changer ce qu'il vérifie.
