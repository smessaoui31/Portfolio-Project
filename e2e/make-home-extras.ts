// A past edition (for the archive) and an open poll on the end-to-end database, as the home page
// shows them in production. Idempotent: tsx e2e/make-home-extras.ts
import { prisma } from "../src/lib/db";

async function main() {
  if (!process.env.DATABASE_URL?.includes("_test")) throw new Error("Refus : base *_test uniquement.");
  const product = await prisma.product.findFirstOrThrow({ where: { name: "Margarita" } });
  const past = { productId: product.id, startsAt: new Date("2026-09-01T00:00:00Z"), endsAt: new Date("2026-10-31T22:59:59Z"), brothersNote: "Édition de test." };
  await prisma.edition.upsert({ where: { number: 90 }, update: past, create: { number: 90, ...past } });
  if ((await prisma.poll.count({ where: { title: "Prochaine édition (test)" } })) === 0) {
    await prisma.poll.create({
      data: {
        title: "Prochaine édition (test)",
        closesAt: new Date("2026-12-31T22:59:59Z"),
        candidates: { create: [{ name: "La Truffe", position: 0 }, { name: "La Basquaise", position: 1 }] },
      },
    });
  }
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
