# O'Frero Pizza : sécurité (design)

Date : 2026-11-30
Statut : validé (design approuvé en conversation le 2026-11-30)
App : `O-FreroApp/web`

## 1. Intention

L'audit du 2026-11-26 a trouvé deux failles élevées et deux moyennes. Le client a choisi de corriger les quatre :

1. N'importe qui peut envoyer des commandes « payées au retrait » à la chaîne. La cuisine les recevrait toutes.
2. Aucun en-tête de sécurité : l'admin peut être affiché dans un site piégé, le HTTPS n'est pas imposé, les liens de suivi peuvent fuiter.
3. La limite d'essais de mot de passe vit en mémoire, alors qu'en production il y aura plusieurs serveurs. L'admin n'a pas de deuxième facteur.
4. Un compte dont l'e-mail n'est pas vérifié peut voter : on peut bourrer l'urne avec des comptes jetables.

## 2. Objectifs

- Limiter les commandes payées au retrait par numéro, par e-mail et par connexion, et piéger les robots simples.
- Envoyer les en-têtes de sécurité, dont une politique de scripts stricte compatible avec Stripe, Apple Pay et Google Pay.
- Garder en base le compteur d'essais de Better Auth, avec des règles plus strictes, et lire la vraie adresse IP derrière Vercel.
- Rendre obligatoire, pour les comptes admin, un code à 6 chiffres donné par une application d'authentification.
- Réserver le vote aux comptes dont l'e-mail est vérifié.

## 3. Non-objectifs

- Deuxième facteur pour les clients.
- CAPTCHA ou service anti-robot extérieur.
- Les constats faibles de l'audit (5 à 9), sauf ce qui tombe naturellement avec ce travail.
- Protections au niveau de l'hébergeur (pare-feu Vercel, limites de requêtes globales).

## 4. Anti-objectifs (échec même si ça marche techniquement)

- Bloquer de vrais clients : une famille sur le même wifi, des clients derrière le même opérateur mobile, un client dont la carte est refusée et qui réessaie.
- Rendre l'admin pénible sur l'écran de la cuisine : le code ne doit pas être demandé à chaque visite.
- Casser le paiement en ligne, Apple Pay ou Google Pay.
- Ajouter un interrupteur de test capable de désactiver une protection en production.
- Garder en clair, dans les compteurs de commandes, des numéros, des e-mails ou des adresses IP.

## 5. Contraintes

- Hébergement prévu : Vercel (README). Plusieurs instances, sans état partagé en mémoire : tout compteur va en base.
- Vercel fixe lui-même `x-real-ip` et `x-forwarded-for` (une seule adresse, celle du client). Ailleurs, ces en-têtes ne sont pas fiables sans proxy de confiance.
- Better Auth 1.7.25 (installé) :
  - `rateLimit.storage: "database"` ;
  - `advanced.ipAddress.ipAddressHeaders` ;
  - plugin `twoFactor` (TOTP, codes de secours, appareil de confiance 30 jours, blocage après 10 échecs consécutifs par défaut).
  - Sans IP lisible, Better Auth met toutes les requêtes dans un seul compteur partagé : le réglage des en-têtes est obligatoire.
- Next 16 : la politique de scripts avec nonce passe par `src/proxy.ts`, et elle exige un rendu à la demande.
- Le pied de page appelle déjà `connection()` : les pages du site sont déjà rendues à chaque visite.
- Stripe (docs.stripe.com/security/guide, section Stripe.js) :
  - `script-src` : `https://js.stripe.com`, `https://*.js.stripe.com` ;
  - `frame-src` : `https://js.stripe.com`, `https://*.js.stripe.com`, `https://hooks.stripe.com` ;
  - `connect-src` : `https://api.stripe.com`.
  - Pas d'Address Element ni de Link : `maps.googleapis.com` et `link.com` ne sont pas nécessaires.
- Les tests d'intégration tournent sur la vraie base de test. Les tests de bout en bout tournent sur un build de production (`next start`) avec `E2E=1`.

## 6. Approches

| Sujet | Retenu | Écarté | Pourquoi |
|---|---|---|---|
| Anti-spam des commandes | Compteur maison en base (une ligne par commande, clé hachée), limites par téléphone, e-mail et IP, plus un champ piège | CAPTCHA (Turnstile, reCAPTCHA) | Le CAPTCHA freine les vrais clients et fait passer chaque visite par un service tiers. |
| | | Compteur en mémoire | Inutile avec plusieurs instances Vercel. |
| Politique de scripts | Nonce par requête dans `proxy.ts`, avec `strict-dynamic` | `'unsafe-inline'` sans nonce | Laisse passer un script injecté. Le nonce ne coûte rien ici, puisque tout est déjà rendu à la demande. |
| Compteur de connexion | Stockage `database` de Better Auth | Mémoire (actuel) | Remis à zéro à chaque redémarrage, non partagé entre instances. |
| Deuxième facteur | Application d'authentification (TOTP), choix du client | Code par e-mail | L'admin ne serait pas plus protégé que la boîte mail, et ça dépend de la livraison des e-mails. |
| Vote | Refus côté serveur si l'e-mail n'est pas vérifié | Masquer le vote côté client seulement | Ne protège rien. |

## 7. Design

### 7.1 Commandes : limites et champ piège

**Adresse du client.** Une seule fonction `clientIp(headers)` lit, dans l'ordre, les en-têtes `x-real-ip` puis `x-forwarded-for`. Elle n'accepte qu'une valeur contenant une seule adresse IP valide. Sinon elle renvoie `null`.
- La même liste d'en-têtes (`IP_HEADERS`) est passée à Better Auth (`advanced.ipAddress.ipAddressHeaders`), pour que les deux compteurs voient la même adresse.

**Compteur.** Une table `RateHit` (`key`, `createdAt`, index sur les deux) enregistre une ligne par commande comptée.
- Chaque clé est un HMAC-SHA256 calculé avec `BETTER_AUTH_SECRET` à partir de :
  - `ip:<adresse>` ;
  - `phone:<numéro normalisé>`, où `+33X…` devient `0X…` et où espaces, points et tirets sont retirés ;
  - `email:<adresse en minuscules>`.
- Aucune donnée en clair dans cette table.
- À chaque enregistrement, les lignes de plus de 24 h sont effacées. Les lignes de plus de 24 h de la table `rateLimit` de Better Auth le sont aussi : elles contiennent des IP en clair.

**Règles.**
- Elles ne s'appliquent qu'aux commandes payées au retrait (`AT_PICKUP`).
  - Une commande payée en ligne n'arrive en cuisine qu'une fois payée.
  - Un client dont la carte est refusée doit pouvoir réessayer.
- Plafonds :
  - même numéro : 3 commandes par 60 minutes ;
  - même e-mail : 3 commandes par 60 minutes ;
  - même IP : 5 commandes par 15 minutes. Cette limite est sautée si l'IP est inconnue ; les deux autres s'appliquent quand même.
- Juste après la validation du formulaire, et avant tout calcul de panier, la commande réserve ses lignes de compteur en une seule transaction. Un verrou par clé (`pg_advisory_xact_lock`), pris dans un ordre fixe, fait attendre les requêtes simultanées sur les mêmes clés : dix commandes envoyées au même instant avec le même numéro donnent exactement trois commandes.
- Si la commande est refusée ou échoue ensuite (créneau, panier, paiement), ses lignes sont rendues : une commande refusée n'est pas comptée.
- Correction après relecture : une première version vérifiait le compteur avant la commande et le remplissait après. Elle laissait passer toutes les requêtes simultanées, sans limite, et non « une de plus » comme on le pensait.

**Refus.** Un nouveau code d'erreur `RATE_LIMITED`, avec ce message :
> « Tu as déjà passé plusieurs commandes en peu de temps. Pour en passer une autre, appelle-nous au 06 15 80 51 47. » (numéro principal, `SITE.phoneDisplay` dans `src/lib/site.ts`).

**Champ piège.**
- Le formulaire de coordonnées contient un champ `website` (libellé « Site web »). Il est hors écran, `tabIndex={-1}`, `autoComplete="off"` et `aria-hidden`.
- Le schéma de commande l'accepte en option. S'il n'est pas vide, la commande est refusée avec l'erreur générique `VALIDATION`, et rien n'est compté.

**Interface serveur.** `placeOrder(input, ctx)` reçoit `ctx.ip?: string | null`. L'action `placeOrderAction` le remplit avec `clientIp(await headers())`.

### 7.2 En-têtes de sécurité

**`src/proxy.ts`** génère un nonce aléatoire (base64, 16 octets) à chaque requête. Il pose `Content-Security-Policy` sur la requête et sur la réponse, comme le fait la doc Next 16. Il exclut `_next/static`, `_next/image`, `favicon.ico`, `api/` et les préchargements.

Politique (production) :

```
default-src 'self';
script-src 'self' 'nonce-<nonce>' 'strict-dynamic' https://js.stripe.com https://*.js.stripe.com;
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self';
connect-src 'self' https://api.stripe.com;
frame-src 'self' https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com;
frame-ancestors 'none';
object-src 'none';
base-uri 'self';
form-action 'self'
```

- En développement : `'unsafe-eval'` est ajouté à `script-src` (exigé par React en dev).
- Pas de `upgrade-insecure-requests` : HSTS impose déjà le HTTPS, toutes les ressources sont sur le site ou en HTTPS chez Stripe, et la directive casserait les tests sur `http://localhost`.
- `style-src 'unsafe-inline'` reste nécessaire : Motion et next/font posent des styles en ligne.
- Le layout racine appelle `await connection()`, pour que toutes les pages, y compris la 404, soient rendues à la demande et reçoivent le nonce.
- Réconciliation avec le poste d'impression de la cuisine (arrivé sur `main` en parallèle) : il imprime chaque ticket dans une iframe cachée du site.
  - `frame-src` autorise donc `'self'`.
  - La page `/admin/commandes/[id]/ticket` reçoit `frame-ancestors 'self'` (proxy) et `X-Frame-Options: SAMEORIGIN` (`next.config.ts`).
  - Toute autre page garde `frame-ancestors 'none'` et `DENY`.

**`next.config.ts` → `headers()`**, sur toutes les routes :
- `Strict-Transport-Security: max-age=63072000; includeSubDomains`, en production seulement, sans `preload` (engagement difficile à défaire) ;
- `X-Frame-Options: DENY` ;
- `X-Content-Type-Options: nosniff` ;
- `Referrer-Policy: strict-origin-when-cross-origin` ;
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), browsing-topics=()`. `payment` n'est pas restreint, pour garder Apple Pay et Google Pay dans l'iframe Stripe.
- Sur `/suivi/:path*` : `Referrer-Policy: no-referrer`.

Note pour plus tard : quand les photos seront hébergées hors du site, il faudra ajouter leur domaine à `img-src`.

### 7.3 Connexion : compteur en base et règles

Dans `src/lib/auth.ts` :
- `rateLimit` :
  - `storage: "database"` ;
  - `enabled: true`, partout : même comportement en dev, en test et en production. Les appels serveur directs (`auth.api.*`) ne passent pas par le compteur ;
  - `customRules` :
    - `/sign-in/email` : 10 par 15 min ;
    - `/sign-up/email` : 5 par heure ;
    - `/request-password-reset` : 5 par heure ;
    - `/send-verification-email` : 5 par heure.
  - Le plan vérifie, dans le code installé, comment ces clés sont comparées au chemin.
- `/two-factor/*` : 10 par minute (le plugin met 3 par 10 s, soit 18 par minute, par rafales). Le blocage du compte après 10 codes faux consécutifs reste le vrai rempart.
- `advanced.ipAddress.ipAddressHeaders: IP_HEADERS`.
- Nouvelle table `rateLimit`, au schéma Better Auth : `id`, `key` unique, `count`, `lastRequest` en bigint.

### 7.4 Deuxième facteur pour les admins

**Branchement.**
- Serveur : plugin `twoFactor({ issuer: "O'Frero Pizza" })`.
- Client : `twoFactorClient()`, sans redirection automatique : le formulaire de connexion gère lui-même la réponse `twoFactorRedirect`.
- Schéma :
  - `user.twoFactorEnabled` (booléen, faux par défaut) ;
  - une table `twoFactor` (`id`, `secret`, `backupCodes`, `userId`, `verified`, `failedVerificationCount`, `lockedUntil`), au schéma du plugin.

**Garde.**
- `requireAdmin()` exige toujours le rôle `ADMIN`. Si `twoFactorEnabled` est faux, elle redirige vers `/compte/securite`.
- La route `/api/admin/orders/latest` renvoie 404 dans ce cas.
- Une nouvelle session d'un compte à deux facteurs n'existe qu'après le code, ou sur un appareil de confiance. Les sessions ouvertes avant l'activation, elles, n'ont jamais donné de code : la page de configuration déconnecte donc tous les autres appareils juste après l'activation (`revokeOtherSessions`). Ensuite, l'indicateur du compte suffit à la garde.
- Correction après relecture : la première version affirmait qu'il n'y avait rien à vérifier par session, ce qui laissait les sessions d'avant l'activation entrer dans l'admin sans code.

**Page `/compte/securite`.**
- Elle appelle `requireUser()`. Un compte non admin reçoit une 404 : la page est réservée aux admins pour l'instant.
- Hors de `/admin`, donc sans boucle de redirection.
- Pas encore activé, quatre étapes :
  1. Explication courte, puis champ mot de passe, puis `twoFactor.enable({ password })`.
  2. QR code (`react-qr-code` 2.2.0, rendu SVG du `totpURI`) et clé en texte, par groupes de 4, pour une saisie manuelle.
  3. Les 10 codes de secours, avec l'invitation à les imprimer ou à les ranger.
  4. Champ « Code à 6 chiffres », puis `twoFactor.verifyTotp({ code })`. En cas de succès : « Double authentification activée » et un lien vers `/admin`.
- Déjà activé : un état simple (« Activée ») et le rappel de la marche à suivre si le téléphone est perdu.
- Pas de bouton pour désactiver, puisque c'est obligatoire pour un admin.

**Connexion.**
- Si `signIn.email` répond `twoFactorRedirect`, le formulaire passe à une étape « Code de vérification » :
  - champ à 6 chiffres (`inputMode="numeric"`, `autoComplete="one-time-code"`) ;
  - case « Faire confiance à cet appareil pendant 30 jours », décochée par défaut ;
  - lien « Utiliser un code de secours », qui bascule vers un champ texte et `verifyBackupCode`.
- En cas de succès, même redirection qu'une connexion normale (`safeNext`).
- Erreurs :
  - code faux : « Code incorrect. » ;
  - compte bloqué : « Trop d'essais. Réessaie dans quelques minutes. » (codes d'erreur du plugin vérifiés au plan).

**Secours.**
- Script `scripts/reset-2fa.ts`, lancé par `npm run admin:reset-2fa -- <email> --yes`. Il supprime la ligne `twoFactor`, remet `twoFactorEnabled` à faux et ferme les sessions du compte.
- À la connexion suivante, l'admin est renvoyé vers la page de configuration.
- Le README documente la commande.

**Seed.** L'admin est créé sans deuxième facteur. Sa première visite de l'admin l'envoie configurer.

### 7.5 Votes

- `castVote` charge l'utilisateur. Si `emailVerified` est faux, il renvoie `{ ok: false, error: "NOT_VERIFIED" }`.
- L'action relaie cette erreur.
- La carte du vote affiche « Confirme ton adresse e-mail pour voter. » et un lien vers `/compte`, où l'e-mail de confirmation peut être renvoyé (le plan vérifie ce lien).

## 8. Tests

**Intégration (vraie base).**
- Limites de commande :
  - la 4e commande au retrait avec le même numéro est refusée (`RATE_LIMITED`) ;
  - pareil avec le même e-mail ;
  - la 6e avec la même IP est refusée ;
  - les commandes en ligne ne sont pas limitées ;
  - une IP inconnue saute la limite IP ;
  - `+33` et `0` comptent comme le même numéro ;
  - aucune donnée en clair dans `RateHit` ;
  - les lignes de plus de 24 h sont effacées ;
  - le champ piège rempli donne `VALIDATION` sans rien compter.
- `clientIp` : une adresse valide est acceptée ; une liste de plusieurs adresses ou une valeur invalide donne `null` ; `x-real-ip` passe avant `x-forwarded-for`.
- Vote : un compte non vérifié reçoit `NOT_VERIFIED`, et un compte vérifié vote.
- Garde admin : un admin sans deuxième facteur est redirigé vers `/compte/securite`, et un admin avec deuxième facteur passe.
- Script de secours : après passage, `twoFactorEnabled` est faux et la ligne a disparu.

**Unitaires.**
- La politique de scripts contient le nonce et les domaines Stripe, `frame-ancestors 'none'`, et `'unsafe-eval'` seulement en dev.

**Bout en bout (build de production).**
- Chaque test reçoit sa propre adresse `x-real-ip` aléatoire, pour que les tests ne se bloquent pas entre eux. C'est le vrai chemin du code, pas un contournement.
- L'horloge des tests de bout en bout est figée (`OFRERO_NOW`), donc les fenêtres ne s'écoulent jamais pendant un run. Chaque commande de test utilise un numéro de téléphone aléatoire.
- Un nouvel admin configure son deuxième facteur : QR code, clé lue sur la page, code généré par le test avec `@better-auth/utils/otp`, puis accès à l'admin.
- Après déconnexion, il se reconnecte avec mot de passe puis code.
- L'admin de seed est configuré une fois au début du run (setup global via l'API Better Auth). Le secret est rangé dans `test-results/`, et le helper `signIn` saisit le code quand il est demandé.
- Les en-têtes sont présents sur l'accueil et `no-referrer` sur une page de suivi.
- Aucune violation de la politique de scripts dans la console sur l'accueil, la carte et la commande.

## 9. Laissé au constructeur

- La mise en page exacte de `/compte/securite` et de l'étape « code », dans le style des formulaires existants.
- Le texte d'explication du deuxième facteur, court et sans jargon.
- Les noms internes des fonctions, tant qu'ils suivent les interfaces ci-dessus.
