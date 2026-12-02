-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'DONE');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "refundStatus" "RefundStatus";

-- Backfill: refunds used to be tracked only through these log messages.
UPDATE "Order" o
SET "refundStatus" = CASE
  WHEN EXISTS (SELECT 1 FROM "OrderLog" l WHERE l."orderId" = o."id" AND l."message" = 'Remboursement effectué') THEN 'DONE'::"RefundStatus"
  ELSE 'PENDING'::"RefundStatus"
END
WHERE EXISTS (
  SELECT 1 FROM "OrderLog" l
  WHERE l."orderId" = o."id"
    AND l."message" IN (
      'Paiement reçu après annulation : à rembourser depuis Stripe',
      'Commande payée en ligne puis annulée : à rembourser depuis Stripe'
    )
);
