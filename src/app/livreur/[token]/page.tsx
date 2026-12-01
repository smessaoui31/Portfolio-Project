import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DepartLink } from "@/components/courier/DepartLink";
import { STATUS_LABELS } from "@/domain/order-status";
import { formatEuros } from "@/lib/money";
import { formatParisTime } from "@/lib/time";
import { getCourierView } from "@/server/courier";

export const metadata: Metadata = { title: "Livraison", robots: { index: false, follow: false } };

/** Opened by the QR code of a delivery ticket, on the courier's phone, without login. */
export default async function CourierPage({ params }: PageProps<"/livreur/[token]">) {
  await connection();
  const { token } = await params;
  const view = await getCourierView(token);
  if (!view) notFound();
  const canLeave = view.status === "RECEIVED" || view.status === "IN_OVEN";
  const out = view.status === "OUT_FOR_DELIVERY";

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-4 py-6">
      <Image src="/logo.png" alt="O'Frero" width={102} height={72} loading="eager" className="mx-auto h-12 w-auto" />
      <p className="text-sm text-muted-2">
        Livraison n°{String(view.number).padStart(4, "0")} · prévue {formatParisTime(new Date(view.slotAt))}
      </p>
      <h1 className="font-display text-5xl">{view.firstName}</h1>
      {out && view.departedAt ? (
        <p className="font-semibold text-ok">En livraison depuis {formatParisTime(new Date(view.departedAt))}</p>
      ) : null}
      <div className="rounded-2xl bg-surface p-4 text-[15px] leading-snug">
        {view.addressLines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <a href={`tel:${view.phone}`} className="mt-2 block text-ember">
          {view.phone}
        </a>
      </div>
      <p
        className={`rounded-xl px-3 py-2 text-center font-bold ${view.toCollect ? "bg-ember text-ember-ink" : "border border-line-2"}`}
      >
        {view.toCollect ? `À ENCAISSER ${formatEuros(view.totalCents)}` : "PAYÉ EN LIGNE"}
      </p>
      <div className="mt-auto pt-4">
        {canLeave || out ? (
          <DepartLink token={token} phone={view.phone} body={view.smsBody} firstName={view.firstName} departed={out} />
        ) : (
          <p className="text-center font-semibold">État : {STATUS_LABELS[view.status]}</p>
        )}
      </div>
    </main>
  );
}
