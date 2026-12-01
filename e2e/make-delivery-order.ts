// A delivery order already paid online, for the service board (online payment does not run in tests):
// tsx e2e/make-delivery-order.ts <firstName> [address line 2]
// Prints {"id","trackingToken"} as JSON on the last line of stdout.
import { randomBytes } from "node:crypto";
import { prisma } from "../src/lib/db";

async function main() {
  const [firstName, line2] = process.argv.slice(2);
  if (!process.env.DATABASE_URL?.includes("_test")) throw new Error("Refus : base *_test uniquement.");
  const product = await prisma.product.findFirstOrThrow({ where: { name: "Margarita" } });
  const size = await prisma.productOptionGroup.findFirstOrThrow({
    where: { productId: product.id, group: { name: "Taille" } },
    include: { group: { include: { options: true } } },
  });
  const medium = size.group.options.find((o) => o.name === "Médium 26 cm")!;
  const order = await prisma.order.create({
    data: {
      trackingToken: randomBytes(24).toString("base64url"),
      customerFirstName: firstName,
      customerPhone: "0600000000",
      customerEmail: `${firstName.toLowerCase()}@exemple.fr`,
      mode: "DELIVERY",
      slotAt: new Date("2026-11-19T18:45:00Z"),
      paymentMethod: "ONLINE",
      status: "RECEIVED",
      subtotalCents: product.priceCents,
      deliveryFeeCents: 300,
      totalCents: product.priceCents + 300,
      addressLine1: "12 rue des Lois",
      addressLine2: line2 ?? null,
      postalCode: "31000",
      city: "Toulouse",
      items: {
        create: [
          {
            productId: product.id,
            name: product.name,
            unitPriceCents: product.priceCents,
            quantity: 1,
            isPizza: true,
            choices: { create: [{ slotId: size.id, optionId: medium.id, label: "Taille", name: medium.name, unitPriceCents: medium.priceCents }] },
          },
        ],
      },
      logs: { create: [{ status: "RECEIVED", message: "Commande de test (paiement en ligne simulé)" }] },
    },
  });
  console.log(JSON.stringify({ id: order.id, trackingToken: order.trackingToken }));
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
