# Remboursements Stripe depuis l'admin : plan d'implémentation

> **Pour les agents :** sous-compétence requise : superpowers:executing-plans (ou superpowers:subagent-driven-development). Les étapes se suivent avec des cases `- [ ]`.

**But :** un bouton « Rembourser » sur la fiche d'une commande à rembourser, qui rembourse via l'API Stripe, et un webhook qui garde l'état aligné sur Stripe.

**Architecture :** l'appel Stripe vit dans `src/server/payments.ts` (`refundPayment`), la logique de commande dans `src/server/lifecycle.ts` (`refundOrder`, gestion de `charge.refunded` et `refund.failed`), l'action serveur dans `src/app/actions/admin-orders.ts`, l'écran dans `src/components/admin/RefundButton.tsx`. Pas de migration : `refundStatus` garde `PENDING` et `DONE`.

**Technologies :** Next.js 16 (actions serveur), Prisma 7, stripe-node 23.1.0 (API `2026-10-28.endive`), Vitest (projet `integration` pour `src/server`), Playwright.

**Spec :** `docs/specs/2026-12-02-remboursements-stripe-design.md`

## Contraintes globales

- Aucun commit sans demande explicite de l'utilisateur (pas d'étape « commit » dans ce plan).
- Textes de l'interface en français, sans emoji.
- Stripe : remboursement total uniquement (`refunds.create({ payment_intent })` sans `amount`). Code d'erreur vérifié en mode test pour un double remboursement : `charge_already_refunded`.
- Les statuts de remboursement Stripe `succeeded` et `pending` valent « remboursé » ; `failed`, `canceled`, `requires_action` valent « refusé ».
- Commandes : `npx vitest run --project integration <fichier>` pour les tests serveur, `npx vitest run --project unit <fichier>` pour `src/domain`. Préfixe : `export PATH=/Users/sofian/.local/node/bin:$PATH`.

## Points de vigilance

1. Double clic, ou deux admins en même temps : un seul remboursement, une seule ligne d'historique, la commande finit « Remboursée ». Test dans la tâche 2.
2. Le webhook `charge.refunded` arrive avant la fin de `refundOrder` : la commande finit « Remboursée » avec une seule ligne de remboursement, et `refundOrder` répond `ok`. Test dans la tâche 2.
3. Stripe ne répond pas : la commande reste « À rembourser », l'admin voit un message. Test dans la tâche 2.
4. `charge.refunded` ou `refund.failed` pour un paiement qui n'est pas une commande O'Frero : rien ne change, rien ne plante. Test dans la tâche 3.
5. Stripe refuse tout de suite le remboursement (`failed`) : la commande reste « À rembourser ». Test dans la tâche 2.

---

### Task 1: `refundPayment` (appel Stripe)

**Fichiers :**
- Modifier : `src/server/payments.ts`
- Test : `src/server/payments.test.ts` (existe, mock de `@/lib/stripe`)

**Interfaces :**
- Produit : `export type RefundOutcome = "REFUNDED" | "ALREADY_REFUNDED" | "REFUSED";` et `export async function refundPayment(intentId: string, orderId: string): Promise<RefundOutcome>`. Lève l'erreur Stripe pour tout autre problème (réseau, clé).

- [ ] **Étape 1 : tests qui échouent.** Étendre le mock de `getStripe()` avec `refunds.create(params)` qui enregistre `params` et renvoie `{ status: refundStatus }` ou lève une erreur réglable. Tests :
  - `refundPayment("pi_1", "order_1")` appelle `refunds.create` avec `{ payment_intent: "pi_1", metadata: { orderId: "order_1" } }` (pas de `amount`) et renvoie `"REFUNDED"` pour `succeeded`, puis pour `pending`.
  - renvoie `"REFUSED"` pour `failed`.
  - renvoie `"ALREADY_REFUNDED"` quand l'appel lève une erreur avec `code: "charge_already_refunded"`.
  - relance l'erreur quand `code` vaut autre chose (`await expect(...).rejects.toThrow()`).
- [ ] **Étape 2 :** lancer `npx vitest run --project integration src/server/payments.test.ts`. Attendu : échec, `refundPayment` n'existe pas.
- [ ] **Étape 3 :** implémenter `refundPayment` dans `src/server/payments.ts`. Lire `code` sur l'erreur levée (les erreurs stripe-node l'exposent).
- [ ] **Étape 4 :** relancer le même test. Attendu : tous verts.

### Task 2: `refundOrder` (cycle de vie)

**Fichiers :**
- Modifier : `src/server/lifecycle.ts`
- Test : `src/server/lifecycle.test.ts` (bloc `describe` des remboursements, autour du test « cancelling a paid online order flags a refund… »)

**Interfaces :**
- Consomme : `refundPayment(intentId, orderId): Promise<RefundOutcome>` (tâche 1).
- Produit :
  - `markRefunded(orderId: string, actor: string | null, message?: string): Promise<boolean>` : vrai si la commande vient de passer `PENDING` vers `DONE`. Message par défaut inchangé (`"Remboursement effectué"`).
  - `export type RefundOrderResult = { ok: true } | { ok: false; error: "NOTHING_TO_REFUND" | "STRIPE_REFUSED" | "STRIPE_UNAVAILABLE" };`
  - `export async function refundOrder(orderId: string, actor: string): Promise<RefundOrderResult>`

- [ ] **Étape 1 : mock.** Dans le `vi.mock("@/server/payments")` du test, ajouter `refundPayment` piloté par `stripeCalls` : `refunds: string[]` (intents remboursés), `refundOutcome: RefundOutcome | "THROW"` (défaut `"REFUNDED"`), `beforeRefund?: () => Promise<void>` appelé avant de répondre.
- [ ] **Étape 2 : tests qui échouent.** Partir d'une commande livrée payée en ligne puis annulée (comme le test existant), donc `refundStatus = "PENDING"` :
  - `refundOrder(id, "admin@ofrero.test")` renvoie `{ ok: true }`, `stripeCalls.refunds` vaut `[intentId]`, `refundStatus` vaut `"DONE"`, une ligne d'historique contient `"Remboursement envoyé à Stripe : 21,00 €"` (montant formaté avec `formatEuros` de `@/lib/money`) et `createdBy` vaut l'admin.
  - Deux appels lancés ensemble (`Promise.all`), le second recevant `"ALREADY_REFUNDED"` : `refundStatus` vaut `"DONE"` et une seule ligne d'historique de remboursement existe.
  - Avec `beforeRefund` qui envoie `charge.refunded` (tâche 3) pour cet intent : réponse `{ ok: true }`, `"DONE"`, une seule ligne de remboursement. (Écrire ce test à la tâche 3, quand le webhook existe.)
  - `refundOutcome = "REFUSED"` : `{ ok: false, error: "STRIPE_REFUSED" }`, `refundStatus` reste `"PENDING"`.
  - `refundOutcome = "THROW"` : `{ ok: false, error: "STRIPE_UNAVAILABLE" }`, `refundStatus` reste `"PENDING"`.
  - Commande sans remboursement en attente (payée au retrait, ou déjà `DONE`) : `{ ok: false, error: "NOTHING_TO_REFUND" }` et aucun appel à `refundPayment`.
  - `refundOutcome = "ALREADY_REFUNDED"` seul : `{ ok: true }`, `"DONE"`, ligne `"Déjà remboursée dans Stripe"`.
- [ ] **Étape 3 :** lancer `npx vitest run --project integration src/server/lifecycle.test.ts`. Attendu : échec, `refundOrder` n'existe pas.
- [ ] **Étape 4 :** implémenter. `refundOrder` lit la commande, sort en `NOTHING_TO_REFUND` si `refundStatus !== "PENDING"` ou sans `stripePaymentIntentId`, appelle `refundPayment` dans un `try` (erreur : `console.warn("[paiement] remboursement impossible", …)` puis `STRIPE_UNAVAILABLE`), et appelle `markRefunded` avec le message qui convient. Une ligne d'historique n'est écrite que si `markRefunded` a fait passer la commande (`updateMany` conditionnel déjà en place).
- [ ] **Étape 5 :** relancer le test. Attendu : tous verts, y compris les anciens tests de `markRefunded`.

### Task 3: webhook `charge.refunded` et `refund.failed`

**Fichiers :**
- Modifier : `src/server/lifecycle.ts` (`handleStripeEvent`)
- Test : `src/server/lifecycle.test.ts` (bloc « Stripe events »)

**Interfaces :**
- Consomme : `markRefunded` (tâche 2).
- Produit : `handleStripeEvent` gère deux événements de plus. L'intent se lit sur `charge.payment_intent` ou `refund.payment_intent`, qui valent une chaîne, un objet avec `id`, ou `null`.

- [ ] **Étape 1 : tests qui échouent.** Helper de test : `chargeRefunded(intentId, refunded = true)` renvoie un événement `{ type: "charge.refunded", data: { object: { payment_intent: intentId, refunded } } }` ; `refundFailed(intentId)` renvoie `{ type: "refund.failed", data: { object: { payment_intent: intentId } } }`. Tests :
  - Commande annulée « À rembourser » + `charge.refunded` total : `"DONE"`, une ligne `"Remboursée depuis Stripe"` avec `createdBy` nul. Envoyé deux fois : toujours une seule ligne.
  - Commande en cours (`refundStatus` nul, payée) + `charge.refunded` total : `"DONE"`.
  - `charge.refunded` partiel (`refunded: false`) : rien ne change.
  - Commande `"DONE"` + `refund.failed` : retour à `"PENDING"`, ligne `"Le remboursement a échoué : à refaire"`.
  - `charge.refunded` et `refund.failed` pour `"pi_inconnu"`, et avec `payment_intent: null` : aucune erreur, aucune commande modifiée.
  - Le test de course de la tâche 2 (webhook reçu pendant `refundOrder`).
- [ ] **Étape 2 :** lancer le test. Attendu : échec sur les nouveaux cas.
- [ ] **Étape 3 :** implémenter les deux `case`. `charge.refunded` total : passer à `DONE` les commandes de cet intent dont `refundStatus` est nul ou `PENDING` (`updateMany` conditionnel, ligne d'historique seulement si une ligne a changé, avec le statut courant de la commande). `refund.failed` : `DONE` vers `PENDING` de la même façon.
- [ ] **Étape 4 :** relancer le test. Attendu : tous verts.

### Task 4: écran admin et textes

**Fichiers :**
- Créer : `src/components/admin/RefundButton.tsx`
- Supprimer : `src/components/admin/RefundDoneButton.tsx`
- Modifier : `src/app/actions/admin-orders.ts` (remplacer `markRefundedAction`), `src/app/admin/commandes/[id]/page.tsx`, `src/app/admin/page.tsx:47`, `src/domain/order-status.ts:72-76`
- Test : `src/domain/order-status.test.ts`

**Interfaces :**
- Consomme : `refundOrder` (tâche 2).
- Produit : `refundOrderAction(orderId: string): Promise<{ ok: boolean; message?: string }>` (avec `requireAdmin()`, l'acteur est `session.user.email`) et `RefundButton({ orderId, amountCents, firstName })`.

- [ ] **Étape 1 : test qui échoue.** Dans `order-status.test.ts` : `cancelConfirmText(true)` contient `"À rembourser"` et `"depuis sa fiche"`, et ne contient plus `"depuis Stripe"`.
- [ ] **Étape 2 :** lancer `npx vitest run --project unit src/domain/order-status.test.ts`. Attendu : échec.
- [ ] **Étape 3 : textes exacts.**
  - `cancelConfirmText(true)` : `"Annuler cette commande ? Elle a été payée en ligne : elle sera marquée « À rembourser », et tu pourras la rembourser depuis sa fiche."`
  - Accueil admin : `"… payée(s) en ligne puis annulée(s) : à rembourser."`
  - Bandeau de la fiche : `"Commande payée en ligne puis annulée : à rembourser."`, bouton `"Rembourser 21,00 €"` (`formatEuros(amountCents)`), pendant l'appel `"Remboursement…"` et bouton désactivé.
  - Confirmation : `"Rembourser 21,00 € à Sam ? Le remboursement part tout de suite par Stripe et ne peut pas être annulé."`
  - Messages d'erreur de l'action, affichés dans un `role="alert"` : `NOTHING_TO_REFUND` → `"Cette commande n'a plus rien à rembourser : la page a été mise à jour."` ; `STRIPE_REFUSED` → `"Stripe a refusé le remboursement. Réessaie, ou rembourse depuis le tableau de bord Stripe."` ; `STRIPE_UNAVAILABLE` → `"Stripe ne répond pas. Réessaie dans un instant."` Après une réponse, `router.refresh()`.
  - Fiche : badge `"REMBOURSÉE"` quand `refundStatus === "DONE"`, à côté de `"À REMBOURSER"` et dans le même style, en plus discret (bordure plutôt que fond plein).
- [ ] **Étape 4 :** relancer le test unitaire, puis `npm run -s lint` et `npm run -s typecheck`. Attendu : verts, plus aucune référence à `RefundDoneButton` ni `markRefundedAction`.

### Task 5: e2e réel, README et vérification

**Fichiers :**
- Modifier : `e2e/guest-delivery.spec.ts`, `README.md` (section « Paiement Stripe en local » et étape 3 du déploiement)

- [ ] **Étape 1 : e2e sous `E2E_STRIPE=1`.** Nouveau test `"the admin refunds a cancelled delivery paid online"` : payer comme le test existant (factoriser le paiement dans une fonction locale du fichier), puis dans une nouvelle page `signIn(admin, testEnv.ADMIN_EMAIL!, testEnv.ADMIN_PASSWORD!)`, ouvrir `/admin/commandes`, cliquer la ligne `/· Sam/`, accepter les boîtes de confirmation (`admin.on("dialog", (d) => d.accept())`), cliquer `"Annuler la commande"`, voir `"À REMBOURSER"`, cliquer `/^Rembourser 21,00/`, voir `"REMBOURSÉE"` et plus de bouton `Rembourser`. Le prénom doit être unique dans la base e2e si un autre test utilise « Sam » (sinon prendre un autre prénom).
- [ ] **Étape 2 : README.** Ajouter `charge.refunded` et `refund.failed` aux événements du webhook de production et à la commande `stripe listen` locale.
- [ ] **Étape 3 : vérification.** `stripe listen` avec les nouveaux événements vers 3010 et 3120, puis `E2E_PORT=3120 E2E_STRIPE=1 npx playwright test e2e/guest-delivery.spec.ts e2e/admin.spec.ts`. Attendu : tous verts, et dans `stripe listen` un `charge.refunded` répondu en 200. Puis vérification à la main sur le serveur de dev : rembourser la commande de test n°0011 ou 0012 après annulation, et un remboursement fait depuis le tableau de bord Stripe.
- [ ] **Étape 4 :** `npm run -s lint`, `npm run -s typecheck`, `npm test`. Attendu : tout vert.
