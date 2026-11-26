# Impression automatique des tickets en cuisine

Conception courte, 26/11/2026.

## Pourquoi

Avec l'ancien site (WordPress et WooCommerce), chaque commande arrivait dans le tableau de bord et quelqu'un cliquait pour l'imprimer sur l'imprimante réseau de la cuisine. En plein rush, un clic oublié, c'est une commande qui ne part pas au four. Le nouveau site doit sortir le ticket tout seul, avec un bouton pour réimprimer en secours.

## Objectifs

- Chaque commande qui passe en « Reçue » sort une fois sur l'imprimante de la cuisine, dans les 15 secondes environ, sans clic.
- Bouton « Imprimer » sur chaque ligne de la liste des commandes, en plus de celui de la fiche commande, pour réimprimer à tout moment.
- La liste montre si le ticket d'une commande est sorti.

## Hors sujet

- Imprimante qui va chercher elle-même les tickets sur le serveur (Epson Server Direct Print, Star CloudPRNT) : dépend du modèle, inconnu à ce jour. Pourra s'ajouter plus tard sur la même file d'impression.
- Ticket de caisse client avec mentions légales (TVA, SIRET).
- Plusieurs imprimantes ou plusieurs postes d'impression.

## À éviter absolument

- Deux tickets pour la même commande parce que deux onglets ou deux appareils ont l'admin ouvert.
- Des tickets qui partent depuis le téléphone ou l'ordinateur personnel d'un admin.
- Une rafale de vieux tickets à l'allumage du poste.

## Contraintes

- Le site tourne sur un VPS, hors de la pizzeria : il ne peut pas joindre l'imprimante. L'impression part donc du navigateur de l'ordinateur de la cuisine, où l'imprimante réseau est installée.
- Un navigateur demande toujours confirmation avant d'imprimer, sauf Chrome lancé avec l'option `--kiosk-printing`, qui imprime directement sur l'imprimante par défaut.

## Approches

1. **Un clic, comme avant** : boutons d'impression dans la liste et dans l'alerte. Simple, mais un oubli en rush ne donne pas de ticket.
2. **Impression automatique depuis l'admin ouvert en cuisine** (choisie) : le poste de cuisine imprime chaque nouvelle commande, le bouton reste pour réimprimer. Demande un réglage de Chrome sur ce poste, et rien ne sort si le poste est éteint (les commandes du jour en attente sortent à son retour).
3. **L'imprimante va chercher les tickets elle-même** : aucun ordinateur nécessaire, mais seulement avec certains modèles Epson ou Star. Écartée tant que le modèle n'est pas connu.

## Conception

1. **Données** : `Order.printedAt` (date, vide par défaut), avec sa migration. Il est rempli au moment où un poste prend la commande pour l'imprimer.
2. **Poste de cuisine** : un interrupteur « Impression auto » dans le header de l'admin, retenu par l'appareil (stockage local du navigateur), éteint par défaut. Seul un appareil où il est allumé imprime.
3. **File d'impression côté serveur** : `claimPrintJobs(now)` prend en une seule opération atomique les commandes « Reçue », sans `printedAt`, dont le créneau tombe aujourd'hui (jour de Paris), leur donne `printedAt = now` et renvoie leurs identifiants par numéro croissant. Deux postes ou deux onglets qui demandent en même temps ne reçoivent jamais la même commande. Route `POST /api/admin/print-queue`, réservée aux admins.
4. **Impression côté navigateur** : quand l'interrupteur est allumé, le poste interroge la file toutes les 15 secondes. Pour chaque commande reçue, il charge la page ticket existante (`/admin/commandes/[id]/ticket`, 80 mm) dans un cadre invisible, qui lance l'impression. Les tickets sortent l'un après l'autre.
5. **Réimpression** : le bouton « Imprimer » de la liste et celui de la fiche ouvrent la page ticket. Une réimpression ne change pas `printedAt`.
6. **Affichage** : dans la liste, les commandes « Reçue » montrent « Ticket sorti » ou « Ticket en attente ».
7. **Mise en place en cuisine** (README) : imprimante réseau définie comme imprimante par défaut, raccourci Chrome avec `--kiosk-printing` ouvert sur l'admin, interrupteur « Impression auto » allumé, son activé.

## Choix laissés à la réalisation

- Partager ou non le minuteur de 15 secondes avec l'alerte de nouvelle commande.
- Délai entre deux tickets et façon de détecter la fin d'une impression dans le cadre.

## Risque connu

Si l'imprimante n'a plus de papier, la commande est quand même marquée « Ticket sorti » : on la ressort avec le bouton « Imprimer ». Le bip et la liste restent là pour signaler chaque commande.
