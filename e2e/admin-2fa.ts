// Turns on the second factor of the seeded admin, as the security page does, and keeps the
// secret for the sign-in helper: tsx e2e/admin-2fa.ts <output file>
import { writeFileSync } from "node:fs";
import { prisma } from "../src/lib/db";
import { enableTwoFactorFor } from "../src/server/test/auth";

async function main() {
  const [output] = process.argv.slice(2);
  if (!process.env.DATABASE_URL?.includes("_test")) throw new Error("Refus : base *_test uniquement.");
  const { secret } = await enableTwoFactorFor(process.env.ADMIN_EMAIL!, process.env.ADMIN_PASSWORD!);
  writeFileSync(output, secret);
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
