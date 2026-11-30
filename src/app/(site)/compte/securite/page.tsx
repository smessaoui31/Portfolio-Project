import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TwoFactorSetup } from "@/components/account/TwoFactorSetup";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sécurité", robots: { index: false } };

/** For now only admins have a second factor (mandatory for them, see adminAccess). */
export default async function SecuritePage() {
  const session = await requireUser("/compte/securite");
  if (session.user.role !== "ADMIN") notFound();
  return <TwoFactorSetup enabled={Boolean(session.user.twoFactorEnabled)} />;
}
