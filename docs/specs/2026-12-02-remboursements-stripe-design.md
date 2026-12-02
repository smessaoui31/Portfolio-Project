# O'Frero Pizza : remboursements Stripe depuis l'admin (design court)

Date : 2026-12-02
Statut : validé (design approuvé en conversation le 2026-12-02)

## Intention

Aujourd'hui, une commande payée en ligne puis annulée (ou payée après son annulation) passe « À rembourser ». L'admin rembourse dans le tableau de bord Stripe, puis revient cliquer « Remboursement fait ». Rien ne relie les deux gestes : on peut marquer « fait » sans avoir remboursé, ou rembourser et oublier de marquer. Le but : rembourser en un clic depuis la fiche de la commande, et que l'état suive Stripe tout seul.

## Approches

- **A. Automatique** : annuler une commande payée la rembourse aussitôt, et un paiement tardif est remboursé tout seul. Le moins de gestes, mais une annulation par erreur rembourse pour de bon.
- **B. Bouton « Rembourser » (choisie)** : l'annulation ne change pas ; la fiche de la commande à rembourser a un bouton qui rembourse via l'API Stripe. L'admin garde la décision, un clic de plus.
- **C. Synchronisation seulement** : on rembourse toujours dans le tableau de bord, le webhook marque la commande remboursée. Le plus petit changement, mais toujours deux outils.

## Objectifs

- Un bouton « Rembourser 21,00 € » sur la fiche d'une commande « À rembourser », avec confirmation, qui rembourse la totalité via Stripe et passe la commande en « Remboursée ».
- Un remboursement fait dans le tableau de bord Stripe est reconnu par le webhook (`charge.refunded`) : la commande passe « Remboursée » sans clic.
- Un remboursement refusé plus tard par la banque (`refund.failed`) remet la commande « À rembourser », avec une ligne dans l'historique.

## Non-objectifs

- Remboursement automatique à l'annulation (approche A).
- Remboursement partiel choisi dans l'admin.
- E-mail du site au client pour le remboursement (Stripe envoie son reçu si les reçus sont activés).

## Design

- **Serveur** (`src/server/payments.ts`) : `refundPayment(intentId)` appelle `refunds.create({ payment_intent })` sans montant, donc le reste à rembourser.
- **Cycle de vie** (`src/server/lifecycle.ts`) : `refundOrder(orderId, actor)` ne fait rien si la commande n'est pas « À rembourser » ou n'a pas de paiement Stripe. Si Stripe répond `succeeded` ou `pending`, la commande passe « Remboursée », avec « Remboursement envoyé à Stripe : 21,00 € » dans l'historique. Si Stripe dit que le paiement est déjà remboursé, elle passe aussi « Remboursée » (cas d'un webhook manqué). Toute autre erreur laisse la commande « À rembourser » et affiche le message à l'admin.
- **Double clic** : Stripe refuse un deuxième remboursement total du même paiement, et le passage à « Remboursée » est conditionnel (`refundStatus = PENDING`). Pas de nouvel état ni de migration.
- **Webhook** : `charge.refunded` totalement remboursé passe la commande « Remboursée » (même si elle n'était pas « À rembourser », par exemple un geste commercial) ; un remboursement partiel ne change rien. `refund.failed` remet « À rembourser ».
- **Admin** : le bandeau rouge garde son texte sans « depuis Stripe », et son bouton devient « Rembourser 21,00 € ». La confirmation précise que le remboursement part tout de suite et ne s'annule pas. Le bouton « Remboursement fait » disparaît : le webhook et le cas « déjà remboursé » le remplacent. Une commande remboursée affiche un badge « REMBOURSÉE ». Le texte de confirmation d'annulation et le bandeau de l'accueil admin ne parlent plus du tableau de bord.
- **Sécurité** : action serveur réservée aux admins (`requireAdmin`, donc deuxième facteur).
- **Événements Stripe** : ajouter `charge.refunded` et `refund.failed` au webhook de production (README) et à `stripe listen` en local.

## Laissé au constructeur

- Libellés exacts et place du badge « REMBOURSÉE ».
- Test e2e réel (sous `E2E_STRIPE=1`) seulement si les aides admin existantes le rendent simple ; sinon tests d'intégration et vérification manuelle avec un vrai remboursement de test.
