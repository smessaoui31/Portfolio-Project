# Tableau de service dans l'admin (design)

Date : 2026-11-30
Statut : en attente de validation (le principe et l'approche A ont été validés en conversation)

## 1. Intention

Pendant le service, il faut ouvrir chaque commande pour voir ce qu'elle contient et la faire avancer. On perd du temps, et on perd de vue l'ensemble.

Le tableau de bord de l'admin devient l'écran de service :
- une colonne par étape ;
- une carte par commande, avec son contenu ;
- le bouton de l'étape suivante sur la carte.

L'écran de la cuisine est déjà ouvert sur l'admin pour l'impression automatique des tickets (design du 2026-11-26). Le tableau en devient la page d'accueil.

## 2. Objectifs

- Voir d'un coup d'œil, pour aujourd'hui, ce qui est à préparer, au four, prêt, et en livraison.
- Lire une commande sans l'ouvrir : pizzas, tailles, cuisson, suppléments, composition des menus, adresse pour une livraison.
- Faire avancer une commande en une touche depuis sa carte.
- Garder à portée la réimpression du ticket, « Non récupérée », l'annulation, le détail et l'appel au client.

## 3. Non-objectifs

- Glisser-déposer entre colonnes.
- Modifier le contenu d'une commande.
- Revenir à l'étape précédente : les règles de statut actuelles ne le permettent pas, et cela ne change pas.
- Voir d'autres jours que le jour même (la liste « Commandes » le fait déjà).
- Changer l'impression automatique, le bip des nouvelles commandes ou la page détail.

## 4. Anti-objectifs (échec même si ça marche)

- Faire avancer la mauvaise commande d'un geste maladroit.
- Cacher une commande qui attend une action.
- Laisser une carte dans une colonne fausse après un changement fait sur un autre appareil, sans qu'elle se corrige d'elle-même.
- Ralentir le tableau de bord ou casser l'impression automatique.

## 5. Contraintes

- Base de travail : la branche `securite-origin` (origin/main 4d4f9e2 plus la sécurité). L'admin y a déjà :
  - la garde à deux facteurs ;
  - l'alerte des nouvelles commandes (`NewOrderAlert`, vérification toutes les 15 s, puis `router.refresh()`) ;
  - le poste d'impression (`KitchenPrinter`, `Order.printedAt`, « Ticket sorti » ou « Ticket en attente »).
- Les étapes possibles viennent de `nextStatuses(status, mode)` (`src/domain/order-status.ts`). Le serveur les revérifie dans `advanceOrderStatus` (`advanceOrderAction` dans `src/app/actions/admin-orders.ts`), qui appelle `requireAdmin()`.
- Les libellés des boutons existent dans `StatusActions` (« Mettre au four », « Prête », « Partie en livraison », « Récupérée » ou « Livrée », « Non récupérée », « Annuler la commande »), avec les textes de confirmation d'annulation. Ils sont réutilisés à l'identique.
- Les libellés de cuisson viennent de `COOKING_LABELS` (`src/domain/types.ts`). « Normale » ne s'affiche pas.
- Motion est déjà installé (`src/components/motion/springs.ts`) et `MotionConfig reducedMotion="user"` est en place.
- La CSP à nonce est active : pas de script en ligne.
- Interface en français, au tutoiement, sans emoji.

## 6. Approches

| Approche | Retenue | Pourquoi |
|---|---|---|
| A. Tableau préparé par le serveur dans `/admin`, cartes en composants client, rafraîchi par l'alerte existante et toutes les 30 s | Oui | Même chemin de données que la liste « Commandes ». Pas de nouvelle route à protéger. Assez réactif pour une cuisine. |
| B. Tableau client qui interroge une route JSON toutes les 5 s | Non | Un peu plus réactif entre deux appareils, mais une nouvelle route admin à protéger et plus de code. |
| C. Temps réel (WebSocket, SSE) | Non | Instantané, mais lourd à héberger pour une seule pizzeria. |

## 7. Design

### 7.1 Ce qui est affiché

**Où.** En haut de `/admin`, sous le titre. Les chiffres actuels (KPI, graphique, statuts, fidélité, notes) passent dessous, sans changement.

**Quelles commandes.** Celles du jour de Paris (créneau `slotAt` dans la journée), au statut `RECEIVED`, `IN_OVEN`, `READY` ou `OUT_FOR_DELIVERY`. Elles sont triées par créneau, puis par numéro.
- En attente de paiement : non affichées (pas à préparer).
- Terminées, annulées ou non récupérées : disparaissent du tableau.

**Colonnes et règle de rangement** (fonction pure) :

| Statut | Colonne |
|---|---|
| `RECEIVED` | À préparer |
| `IN_OVEN` | Au four |
| `READY` | Prêtes (à emporter seulement : une livraison passe du four à la route) |
| `OUT_FOR_DELIVERY` | En livraison |

Chaque en-tête de colonne montre son nombre de commandes. Une colonne vide affiche « Rien pour l'instant. ».

**La carte.**
- **En-tête :**
  - l'heure du créneau en gros (`HH:MM`, Paris) ;
  - `n°0012 · Léa` ;
  - les badges « Emporter » ou « Livraison », et « À encaisser » si le paiement est au retrait.
- **En retard :** une commande « À préparer » ou « Au four » dont le créneau est passé a son bord et son heure en rouge, avec « En retard ».
- **Contenu,** une ligne par article : `2× Reine · Large 33 cm · Bien cuite · + Œuf`.
  - Les choix (`OrderItemChoice.name`) suivent le nom, puis la cuisson si elle n'est pas normale, puis les suppléments.
  - Un menu montre ses choix de la même façon.
- **Livraison :** l'adresse sur deux lignes (`addressLine1`, `addressLine2` s'il existe, puis code postal et ville).
- **Ticket :** dans « À préparer », « Ticket sorti » ou « Ticket en attente », comme dans la liste.
- **Pied :** le total, à droite.

### 7.2 Les actions

- **Bouton principal :** la première étape de `nextStatuses(status, mode)` qui n'est ni `CANCELLED` ni `NOT_COLLECTED`, avec le libellé existant. Il occupe toute la largeur de la carte.
- **Menu « Plus »** (bouton `···`, libellé accessible « Plus d'actions pour la commande n°0012 ») :
  - « Non récupérée », si l'étape est possible ;
  - « Annuler la commande », si l'étape est possible, avec la confirmation existante (texte différent si elle a été payée en ligne) ;
  - « Imprimer le ticket » : ouvre `/admin/commandes/[id]/ticket` dans un nouvel onglet, sans toucher `printedAt` ;
  - « Voir le détail » : `/admin/commandes/[id]` ;
  - « Appeler le client » : lien `tel:`.
- **Après une touche :**
  - la carte part tout de suite dans sa nouvelle colonne, ou disparaît si l'étape est terminale, avec une animation de position (Motion `layout`, ressort `SNAPPY`) ;
  - le serveur est appelé, puis la page est rafraîchie ;
  - pendant l'appel, les boutons de cette carte sont désactivés.
- **Si le serveur refuse** (déjà changée sur un autre appareil, ou commande introuvable) :
  - la carte revient à sa place ;
  - elle affiche le message de l'action (« Ce changement n'est plus possible : la page a été mise à jour. ») ;
  - la page est rafraîchie.

### 7.3 Mise à jour

- L'alerte existante rafraîchit déjà la page quand une nouvelle commande arrive (toutes les 15 s).
- En plus, le tableau rafraîchit la page toutes les 30 s, pour voir les changements faits ailleurs.
- Ce rafraîchissement est suspendu pendant une action en cours et quand l'onglet est caché.

### 7.4 Petits écrans

- À partir de `lg` (1024 px) : les quatre colonnes côte à côte, chacune défilant si elle est longue.
- En dessous : un sélecteur d'étapes (`Segmented`) avec les nombres, par exemple « À préparer 3 ». Une seule colonne s'affiche, « À préparer » par défaut.
- Le choix n'est pas retenu d'une visite à l'autre.

### 7.5 Données et interfaces

- **Domaine** (`src/domain/service-board.ts`, fonctions pures testées) :
  - `boardColumn(status): BoardColumn | null`, avec `BoardColumn = "TO_PREPARE" | "IN_OVEN" | "READY" | "OUT_FOR_DELIVERY"` ;
  - `isLate(order, now): boolean` ;
  - `primaryAction(status, mode): OrderStatus | null` ;
  - `itemSummary(item): string`.
- **Serveur** (`src/server/admin/orders.ts`) : `listServiceBoard(date: string): Promise<BoardOrder[]>`. Elle renvoie les champs de la carte, avec les articles, leurs choix et leurs suppléments, en une seule requête.
- **Libellés :** `actionLabel` sort de `StatusActions` vers le domaine (`src/domain/order-status.ts`) pour être partagé. `StatusActions` le réutilise sans changement de comportement.
- **Interface :**
  - `src/components/admin/ServiceBoard.tsx` (client) : colonnes, sélecteur, rafraîchissement ;
  - `src/components/admin/BoardCard.tsx` (client) : carte, bouton, menu.

## 8. Tests

**Unitaires :**
- règle de rangement ;
- retard : passé ou non, et seulement pour « À préparer » et « Au four » ;
- action principale par statut et par mode ;
- résumé d'article (choix, cuisson normale masquée, suppléments).

**Intégration :** `listServiceBoard`
- garde le jour de Paris et les quatre statuts ;
- trie par créneau puis par numéro ;
- inclut articles, choix et suppléments, ainsi que l'adresse d'une livraison.

**Bout en bout :**
- une commande à emporter payée au retrait apparaît dans « À préparer » avec son contenu ;
- « Mettre au four » la fait passer dans « Au four », « Prête » dans « Prêtes », et « Récupérée » la fait disparaître ;
- une commande en livraison, créée par un script de test comme `grant-stamps.ts` (le paiement en ligne n'existe pas en test), montre son adresse et « Partie en livraison » ;
- annuler depuis le menu demande confirmation ;
- en largeur téléphone, le sélecteur affiche une colonne à la fois.

## 9. Laissé au constructeur

- Les couleurs exactes, l'espacement et la taille des cartes, dans le style de l'admin (`src/components/admin/ui.tsx`).
- Le composant du menu « Plus » (menu simple accessible au clavier, ou `<details>`), tant qu'il se ferme au clic dehors et à Échap.
- La façon de suspendre le rafraîchissement pendant une action.
