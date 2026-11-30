import { prisma } from "@/lib/db";

/**
 * Recovery when an admin lost the phone and the backup codes: removes the second factor
 * and signs the account out everywhere. The next visit of the admin leads to the setup page.
 * Returns false when no account has this e-mail.
 */
export async function resetTwoFactor(email: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true } });
  if (!user) return false;
  await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId: user.id } }),
    prisma.session.deleteMany({ where: { userId: user.id } }),
    prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false } }),
  ]);
  return true;
}
