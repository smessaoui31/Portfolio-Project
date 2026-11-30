// Removes the second factor of an account (lost phone and backup codes) and signs it out everywhere.
// Usage: npm run admin:reset-2fa -- <email> --yes
import "dotenv/config";
import { prisma } from "../src/lib/db";
import { resetTwoFactor } from "../src/server/admin/two-factor";

async function main() {
  const email = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
  if (!email) throw new Error("Usage : npm run admin:reset-2fa -- <email> --yes");
  if (!process.argv.includes("--yes")) {
    throw new Error(`Refus : cette commande retire la double authentification de ${email}. Relance avec --yes pour confirmer.`);
  }
  const done = await resetTwoFactor(email);
  await prisma.$disconnect();
  if (!done) throw new Error(`Aucun compte avec l'adresse ${email}.`);
  console.log(`Double authentification retirée pour ${email}. À sa prochaine visite de l'admin, il devra la configurer à nouveau.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
