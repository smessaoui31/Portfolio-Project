# O'Frero Pizza

Site de commande en ligne d'une pizzeria au feu de bois tenue par deux frères à Toulouse (288 rue Henri Desbals, 06 15 80 51 47).

Le client commande sans compte, à emporter (avec un créneau horaire) ou en livraison (selon la zone). Il paie en ligne, ou au retrait pour la vente à emporter. Un compte, facultatif, garde sa carte de fidélité (10 tampons, la 10e pizza offerte), l'historique de ses commandes avec « recommander pareil » et sa collection d'éditions.

La page d'accueil est construite autour de **la pizza du moment**, une édition limitée qui dure deux mois. Elle affiche un numéro d'édition, un compte à rebours et l'archive des éditions passées. L'admin gère les commandes en service (son à chaque nouvelle commande, ticket imprimable), la carte, les éditions, les zones de livraison, les horaires et la fidélité.

- Conception de la refonte : [docs/specs/2026-11-16-ofrero-refonte-design.md](docs/specs/2026-11-16-ofrero-refonte-design.md), et son plan : [docs/plans/2026-11-16-ofrero-refonte.md](docs/plans/2026-11-16-ofrero-refonte.md). Chaque fonctionnalité suivante a sa conception dans [docs/specs](docs/specs) et son plan dans [docs/plans](docs/plans).
- Documentation Holberton : [Stage 1](docs/holberton/stage-1-team-formation.md), [Stage 2](docs/holberton/stage-2-project-charter.md), [Stage 3](docs/holberton/stage-3-technical-documentation.md), [Stage 4](docs/holberton/stage-4-mvp-development.md). Ces documents décrivent la première version (Next.js et une API Express séparée), remplacée par cette refonte.

## Stack

Une seule application Next.js, à la racine du dépôt.

| Rôle | Outil | Version |
|---|---|---|
| Runtime | Node.js | 24 |
| Framework | Next.js (App Router, Turbopack) | 16.4.6 |
| UI | React | 19.3.1 |
| Styles | Tailwind CSS | 4.3.5 |
| Langage | TypeScript | 6.0.3 |
| Base de données | PostgreSQL et Prisma (adaptateur `pg`) | 17 et 7.10.1 |
| Authentification | Better Auth (e-mail et mot de passe, session en cookie) | 1.7.25 |
| Paiement | Stripe (Payment Element et webhook) | 23.1.0 |
| E-mails | Resend (facultatif) | 6.38.1 |
| Validation | Zod | 4.6.7 |
| Panier côté client | Zustand | 5.1.0 |
| Tests | Vitest et Playwright | 5.1.0 et 1.65.1 |

TypeScript reste en 6.0.3 et ESLint en 9.39.5, parce que les plugins de lint de Next 16 ne prennent pas encore en charge TypeScript 7 ni ESLint 10.

## Arborescence

```
.
├── docs/
│   ├── holberton/        livrables Holberton (stages 1 à 4) et leurs schémas
│   ├── specs/            conception validée avant chaque fonctionnalité
│   └── plans/            plan d'implémentation de chaque fonctionnalité
├── e2e/                  parcours Playwright, sur un build de production
├── prisma/               schéma, migrations, seed et carte du restaurant
├── public/               logo et photos des pizzas
├── scripts/              base PostgreSQL locale et remise à zéro
└── src/
    ├── app/
    │   ├── (site)/       pages publiques : accueil, carte, éditions, commande, suivi, compte
    │   ├── admin/        back-office
    │   ├── api/          auth, webhook Stripe, suivi, alertes et file d'impression
    │   └── actions/      actions serveur appelées depuis les pages
    ├── components/       composants React, rangés par fonctionnalité
    ├── domain/           règles métier pures : créneaux, prix, livraison, fidélité, éditions
    ├── server/           services avec accès à la base, testés en intégration
    ├── lib/              auth, base, e-mails, en-têtes de sécurité, utilitaires
    └── emails/           gabarits des e-mails
```

Les tests sont à côté du code qu'ils vérifient (`*.test.ts`). Le serveur recalcule toujours les prix. Toutes les heures sont calculées dans le fuseau `Europe/Paris`.

## Démarrer en local

Les commandes se lancent depuis la racine du dépôt, avec Node 24.

```bash
npm install
```

Ensuite, démarre PostgreSQL. Tu as deux possibilités :

- **Sans Docker** : une vraie instance PostgreSQL 17 locale, sur le port 5433, avec les bases `ofrero` et `ofrero_test` créées automatiquement. Laisse ce terminal ouvert.

  ```bash
  npm run db:local
  ```

- **Avec Docker** : le conteneur écoute sur le port 5433. Il faut ensuite créer une fois la base de test.

  ```bash
  npm run db:up
  ```

  ```bash
  docker compose exec db createdb -U ofrero ofrero_test
  ```

Configure ensuite l'environnement. Copie les deux fichiers d'exemple, puis remplis `BETTER_AUTH_SECRET` (avec `openssl rand -base64 32`) et `ADMIN_PASSWORD` dans `.env` :

```bash
cp .env.example .env
```

```bash
cp .env.test.example .env.test
```

Crée les tables et remplis la base :

```bash
npm run db:migrate
```

```bash
npm run db:seed
```

Puis lance le site :

```bash
npm run dev
```

Le site est sur http://localhost:3000 et l'admin sur http://localhost:3000/admin, avec `ADMIN_EMAIL` et `ADMIN_PASSWORD`.

### Double authentification des admins

Un compte admin doit avoir la double authentification. À sa première visite de l'admin, il est envoyé sur la page « Sécurité » (`/compte/securite`) :
1. Il scanne le QR code avec une application d'authentification (Google Authenticator, l'app Mots de passe de l'iPhone…). Plusieurs personnes peuvent scanner le même code.
2. Il range les 10 codes de secours.
3. Il confirme avec un premier code.

Ensuite, chaque connexion demande le code à 6 chiffres, sauf sur un appareil de confiance (30 jours). Si le téléphone et les codes de secours sont perdus, la personne qui gère le serveur lance :

```bash
npm run admin:reset-2fa -- admin@exemple.fr --yes
```

La commande retire la double authentification du compte et le déconnecte partout. Il devra la configurer à nouveau à sa prochaine visite.

Sans clé Resend, les e-mails (confirmation de commande, vérification d'adresse, mot de passe) s'affichent dans la console du serveur.

Pour simuler une autre date, par exemple entre deux éditions, lance le serveur avec `OFRERO_NOW` :

```bash
OFRERO_NOW=2027-01-05T18:00:00Z npm run dev
```

## Paiement Stripe en local

1. Mets les clés de test dans `.env` : `STRIPE_SECRET_KEY` et `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
2. Transfère les webhooks avec la CLI Stripe, puis copie le secret qu'elle affiche dans `STRIPE_WEBHOOK_SECRET`. Depuis la version 1.55, la CLI exige la liste des événements :

   ```bash
   stripe listen --events payment_intent.succeeded,payment_intent.canceled,charge.refunded,refund.failed --forward-to localhost:3000/api/stripe/webhook
   ```

   La CLI doit écouter le même compte Stripe que les clés de `.env`. Sinon aucun événement n'arrive, et rien ne le signale : le paiement réussi reste confirmé au retour sur la page de suivi, mais les annulations et les paiements tardifs ne sont plus traités. Si `stripe login` t'a connecté à un autre compte ou bac à sable, donne-lui la clé du site avec la variable `STRIPE_API_KEY`, pour `stripe listen` comme pour `stripe listen --print-secret`.

3. Paie avec la carte `4242 4242 4242 4242`. La commande passe à « Reçue » quand le webhook arrive.

Sans clés Stripe, seule la vente à emporter payée au retrait est proposée.

## Impression en cuisine

Un seul ordinateur imprime les tickets, celui de la cuisine.

1. Branche l'imprimante réseau et définis-la comme imprimante par défaut de l'ordinateur.
2. Crée un raccourci Chrome avec `--kiosk-printing`, ouvert sur l'accueil de l'admin : c'est le tableau de service, une colonne par étape (à préparer, au four, prêtes, en livraison) avec le bouton de l'étape suivante sur chaque commande. Utilise un profil Chrome dédié avec `--user-data-dir` : si Chrome est déjà ouvert avec le même profil, `--kiosk-printing` est ignoré. Exemple sous Windows :

   ```text
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing --user-data-dir="C:\ofrero-cuisine" https://<domaine>/admin
   ```

3. Connecte-toi en admin dans cette fenêtre, puis allume « Impression auto » et « Activer le son ». Fais-le sur ce poste seulement : le bouton « Impression auto » n'apparaît pas sur téléphone, et un message te demande de confirmer que c'est bien l'ordinateur de la cuisine.

Allume « Impression auto » avant le service. La première fois, toutes les commandes du jour encore « Reçue » et pas encore imprimées sortent d'un coup.

Chaque nouvelle commande sort ensuite toute seule, une fois.

À savoir :

- « Activer le son » n'est pas mémorisé : clique dessus à nouveau après chaque démarrage de Chrome.
- Chrome ralentit les minuteurs des fenêtres cachées ou réduites, et peut endormir les onglets inactifs. Laisse la fenêtre admin ouverte et au premier plan, avec cet onglet seul.
- Pour limiter ce ralentissement, tu peux ajouter ces options au raccourci : `--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding`.
- « Impression en pause » (en rouge) veut dire que le poste n'arrive pas à joindre le site : session expirée (reconnecte-toi), pas de connexion, ou serveur injoignable. L'impression reprend toute seule dès la prochaine vérification réussie.
- Derrière un proxy inverse (VPS), le proxy ne doit pas ajouter son propre `X-Frame-Options` ou `frame-ancestors`. Sinon la cuisine ne peut pas charger les tickets.

Un ticket raté se ressort avec le lien « Imprimer » de la liste des commandes.

## Tests

| Commande | Ce qu'elle lance |
|---|---|
| `npm run test:unit` | Règles métier (créneaux, prix, fidélité, éditions) |
| `npm run test:int` | Services sur la base `ofrero_test` |
| `npm test` | Les deux |
| `npm run test:e2e` | Parcours complets dans Chromium, sur un build de production (port 3100) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Vérification des types |

Avant le premier lancement des tests de bout en bout, installe Chromium :

```bash
npx playwright install chromium
```

Le paiement Stripe réel n'est testé qu'avec `E2E_STRIPE=1`, des clés de test dans `.env.test` (avec le secret de `stripe listen` dans `STRIPE_WEBHOOK_SECRET`) et `stripe listen` actif vers le port des tests : `localhost:3100/api/stripe/webhook`, ou le port donné par `E2E_PORT`. Les tests vident et remplissent à nouveau la base `ofrero_test`, jamais `ofrero`.

## Déploiement

Le site est prévu pour Vercel, avec une base PostgreSQL hébergée (Neon, Supabase…).

1. Variables d'environnement : toutes celles de `.env.example`. `BETTER_AUTH_URL` doit être l'URL publique du site. Génère un nouveau `BETTER_AUTH_SECRET` pour la production, et choisis pour `ADMIN_EMAIL` une adresse à toi plutôt que celle de l'exemple, avec un `ADMIN_PASSWORD` long. Le seed refuse de donner les droits admin à un compte déjà créé avec cette adresse par quelqu'un d'autre : lance-le avant d'ouvrir le site au public. Ne définis jamais `E2E` ni `OFRERO_NOW` en production.
2. Base de données :

   ```bash
   npx prisma migrate deploy
   ```

   ```bash
   npm run db:seed
   ```

3. Dans le tableau de bord Stripe, crée un webhook vers `https://<domaine>/api/stripe/webhook` avec les événements `payment_intent.succeeded`, `payment_intent.canceled`, `charge.refunded` et `refund.failed`, puis copie son secret dans `STRIPE_WEBHOOK_SECRET`.
   Le site n'accepte que la carte : les autres moyens activés dans Stripe (Klarna, Bancontact…) ne s'affichent pas. Pour Apple Pay et Google Pay, qui passent par la carte : active-les dans Stripe (Paramètres > Moyens de paiement), puis enregistre le domaine du site (Paramètres > Domaines de paiement). Les boutons n'apparaissent qu'ensuite, et seulement sur les appareils qui les proposent.
4. Pour envoyer de vrais e-mails, ajoute `RESEND_API_KEY` et un `EMAIL_FROM` dont le domaine est vérifié chez Resend.
5. À chaque nouvelle version, avant de la servir : applique les migrations, puis réinstalle les dépendances (cela régénère le client Prisma) et reconstruis le site. Sinon le serveur peut échouer avec « Unknown argument printedAt ».

   ```bash
   npx prisma migrate deploy
   ```

   ```bash
   npm ci
   ```

   ```bash
   npm run build
   ```

6. Complète les mentions légales et les CGV : les passages à remplir sont marqués « À compléter ».
7. Avant le premier service qui suit la mise en ligne, chaque compte admin se connecte et configure sa double authentification (page « Sécurité »). Sans elle, l'admin et l'écran de la cuisine restent fermés. Un écran déjà ouvert repart vers la connexion dès son prochain rafraîchissement, au lieu de rester muet.
8. Adresse IP des clients : les limites de commandes et de connexion lisent `x-real-ip` puis `x-forwarded-for` (`IP_HEADERS` dans `src/lib/client-ip.ts`). Vercel remplit ces en-têtes lui-même, ils sont donc fiables. Chez un autre hébergeur, mets en premier l'en-tête que remplit ton proxy de confiance, sinon un client pourrait choisir son adresse.
