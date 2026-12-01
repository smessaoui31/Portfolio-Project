# Ticket plus lisible et QR code du livreur

Conception courte, 30/11/2026.

## Pourquoi

Le ticket de 80 mm sert à la fois au préparateur (quoi cuire) et au livreur (où aller, quoi encaisser). En cuisine, les modifications d'une pizza (cuisson, taille, choix du menu, suppléments) se perdent dans le texte. En livraison, le client ne sait pas quand sa commande part. On veut un ticket plus lisible, aux couleurs de la pizzeria, et un QR code que le livreur scanne en partant pour prévenir le client par SMS.

## Objectifs

- Le ticket garde sa mise en page actuelle, avec le logo en tête, le nom de la pizzeria dessous, et chaque modification d'un article en gras.
- Sur les tickets de livraison, un QR code « Livreur : scanne en partant ».
- Le scan ouvre sur le téléphone du livreur une page sans connexion. Un seul bouton passe la commande en « En livraison » et ouvre l'appli SMS du téléphone avec le message au client déjà écrit. Le livreur n'a plus qu'à envoyer.
- La page de suivi du client affiche « En livraison » dès ce moment.

## Hors sujet

- Envoi automatique du SMS par le serveur (Brevo, OVHcloud, Twilio) : écarté pour l'instant, payant et compte à ouvrir.
- E-mail au client au départ du livreur.
- SIRET sous le nom de la pizzeria : à ajouter quand le numéro sera connu (il manque aussi dans les mentions légales).
- Deux tickets séparés (cuisine et livreur).
- Comptes livreurs, itinéraire, lien vers une appli de cartes.

## À éviter absolument

- Que le client puisse déclencher le départ, par exemple en scannant le ticket collé sur la boîte : le lien du livreur est différent du lien de suivi du client.
- Qu'un QR code ne marche qu'avec un compte admin : la page du livreur ne demande aucune connexion.
- Casser l'impression automatique en cuisine (station qui imprime le ticket dans un cadre caché).

## Contraintes

- Les pages admin exigent un compte admin avec deuxième facteur : le livreur n'en a pas.
- Une page web ne peut pas envoyer un SMS seule : le téléphone demande toujours d'appuyer sur « Envoyer ». Le lien `sms:` ne fait qu'ouvrir le message prérempli.
- iPhone et Android n'écrivent pas le corps d'un lien `sms:` de la même façon (`&body=` contre `?body=`). Les sources sont des retours de développeurs, pas des documents officiels : à vérifier sur de vrais téléphones.
- Le QR contient l'adresse du site (`BETTER_AUTH_URL`). En local, `localhost` ne s'ouvre pas sur un téléphone : pour tester, lancer le serveur sur l'adresse Wi-Fi du Mac, ou attendre la mise en ligne.

## Approches

Canal du message :

1. **Lien SMS ouvert sur le téléphone du livreur** (choisie) : gratuit, aucun compte, vrai SMS. Le livreur appuie sur « Envoyer », et le client reçoit le numéro du livreur.
2. **SMS automatique par un service payant** : rien à faire pour le livreur, expéditeur « OFRERO ». Écartée pour l'instant : coût par SMS, compte et clé d'accès, enregistrement de l'expéditeur.
3. **E-mail automatique** : gratuit et déjà en place, mais lu moins vite qu'un SMS.

Ticket : un seul ticket qui garde la mise en page actuelle (choisi), plutôt qu'un ticket réorganisé en deux zones ou deux tickets à la suite.

## Conception

1. **Ticket** (`src/app/admin/commandes/[id]/ticket/page.tsx`, déjà fait) : logo noir allégé `public/logo-ticket.png` (640 px, 13 Ko, tiré de `public/logo.png`), `SITE.name` et le téléphone dessous ; nom de l'article un peu plus gros ; cuisson, choix et suppléments en gras et en retrait. `AutoPrint` attend le chargement de la page et de ses images avant d'imprimer.
2. **QR code** : en bas des tickets de livraison seulement, avant « Merci et à bientôt », environ 30 mm de côté, avec `react-qr-code` (déjà dans les dépendances), entouré d'une marge blanche de 12 px pour faciliter le scan sur papier thermique. Il pointe vers `BETTER_AUTH_URL/livreur/<jeton>`.
3. **Jeton du livreur** : `<id de commande>.<signature>`, la signature étant un HMAC-SHA256 de `courier:<id>` avec `BETTER_AUTH_SECRET`, tronqué. Pas de colonne ni de migration. Vérification en temps constant ; un jeton faux ou d'une autre commande donne une page introuvable.
4. **Page du livreur** `/livreur/[token]`, sans connexion, hors de la mise en page du site, `noindex` et `Referrer-Policy: no-referrer` comme le suivi. Elle montre le logo, le n° et l'heure prévue, le prénom, le téléphone (lien d'appel), l'adresse complète, « À ENCAISSER » avec le montant ou « PAYÉ EN LIGNE », et le bouton « Je pars, prévenir <prénom> ».
5. **Le bouton** est un lien `sms:` vers le téléphone du client, avec le message en corps (`&body=` sur iPhone et iPad, `?body=` ailleurs, texte encodé). Au même appui, la page envoie `POST /api/livreur/<token>/depart` avec `keepalive`, pour que la requête aboutisse même si l'appli SMS passe au premier plan. Le lien reste inactif tant que la page n'est pas prête (sinon le SMS partirait sans départ enregistré), et un échec de la requête affiche « Le départ n'a pas été enregistré. Appuie à nouveau sur le bouton. » (ajouts après relecture).
6. **Départ** : `startDelivery(orderId)` dans `src/server/lifecycle.ts`. Une commande en livraison, « Reçue » ou « Au four », passe en « En livraison », avec une ligne d'historique signée « Livreur (QR) ». Déjà « En livraison » : rien ne change, sans erreur. Autres états ou commande à emporter : refusé.
7. **États de la page** : « Reçue » ou « Au four » → bouton « Je pars ». « En livraison » → « En livraison depuis HH:MM » et « Renvoyer le SMS » (même lien, sans changer le statut). Livrée, annulée, non payée → l'état seul, sans bouton.
8. **Message** : « Bonjour <prénom>, c'est O'Frero Pizza. Ton livreur vient de partir avec ta commande n°<numéro>, il arrive vers <heure>. Suis-la ici : <lien de suivi> ». Le livreur peut le retoucher avant d'envoyer.

## Tests

- Unitaires : signature et vérification du jeton (valide, modifié, autre commande) ; texte du message ; lien `sms:` pour iPhone et pour Android.
- Intégration : `startDelivery` depuis « Reçue » et « Au four », déjà « En livraison », commande à emporter, livrée, annulée ; ligne d'historique.
- Bout en bout : ticket d'une commande à emporter (logo, nom, gras, pas de QR) ; ticket d'une commande en livraison (QR présent) ; page du livreur sur un écran de téléphone, bouton, lien `sms:` et passage en « En livraison » vu dans l'admin et sur le suivi.
- À la main : impression réelle du ticket, scan du QR et envoi du SMS sur un iPhone et un Android.

## Laissé au choix de l'implémentation

- Format exact du numéro dans le SMS et sur la page (n°1 ou n°0001), longueur de la signature, détection de l'iPhone.
