// Creates a verified admin account (no second factor yet) on the end-to-end database:
// tsx e2e/make-admin.ts <email> <password>
import { auth } from "../src/lib/auth";
import { prisma } from "../src/lib/db";

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!process.env.DATABASE_URL?.includes("_test")) throw new Error("Refus : base *_test uniquement.");
  await auth.api.signUpEmail({ body: { email, password, name: "Admin" } });
  await prisma.user.update({ where: { email }, data: { emailVerified: true, role: "ADMIN" } });
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
