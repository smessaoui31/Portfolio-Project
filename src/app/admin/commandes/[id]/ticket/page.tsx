import Image from "next/image";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import QRCode from "react-qr-code";
import { AutoPrint } from "@/components/admin/AutoPrint";
import { choiceText } from "@/domain/options";
import { COOKING_LABELS } from "@/domain/types";
import { formatEuros } from "@/lib/money";
import { SITE } from "@/lib/site";
import { formatParisDay, formatParisTime } from "@/lib/time";
import { getAdminOrder } from "@/server/admin/orders";
import { courierUrl } from "@/server/courier";
import { requireAdmin } from "@/lib/session";

/** 80 mm receipt for the kitchen printer. */
export default async function TicketPage({ params }: PageProps<"/admin/commandes/[id]/ticket">) {
  await requireAdmin();
  await connection();
  const { id } = await params;
  const order = await getAdminOrder(id);
  if (!order) notFound();
  const toCollect = order.paymentMethod === "AT_PICKUP";

  return (
    <div className="mx-auto w-[80mm] bg-white p-3 font-mono text-[12px] leading-snug text-black print:p-0">
      <style>{"@page { size: 80mm auto; margin: 4mm; } @media print { body { background: #fff !important; } }"}</style>
      <AutoPrint />
      <Image src="/logo-ticket.png" alt="" width={640} height={399} loading="eager" unoptimized className="mx-auto h-auto w-[44mm]" />
      <p className="mt-1 text-center font-bold">{SITE.name}</p>
      <p className="text-center">{SITE.phoneDisplay}</p>
      <hr className="my-2 border-dashed border-black" />
      <p className="text-lg font-bold">n°{String(order.number).padStart(4, "0")}</p>
      <p className="text-lg font-bold">
        {order.mode === "PICKUP" ? "RETRAIT" : "LIVRAISON"} {formatParisTime(order.slotAt)}
      </p>
      <p>{formatParisDay(order.slotAt)}</p>
      <hr className="my-2 border-dashed border-black" />
      <p className="font-bold">{order.customerFirstName}</p>
      <p>{order.customerPhone}</p>
      {order.mode === "DELIVERY" ? (
        <p>
          {order.addressLine1}
          {order.addressLine2 ? <><br />{order.addressLine2}</> : null}
          <br />
          {order.postalCode} {order.city}
        </p>
      ) : null}
      <hr className="my-2 border-dashed border-black" />
      {order.items.map((item) => (
        <div key={item.id} className="mb-1.5">
          <p className="text-[14px] font-extrabold">
            {item.quantity} x {item.name}
            {item.isReward ? " (1 OFFERTE)" : ""}
          </p>
          {item.cooking !== "NORMAL" ? <p className="pl-3 font-bold">{COOKING_LABELS[item.cooking].toUpperCase()}</p> : null}
          {item.choices.map((c) => (
            <p key={c.id} className="pl-3 font-bold">
              {choiceText(c)}
            </p>
          ))}
          {item.supplements.map((s) => (
            <p key={s.id} className="pl-3 font-bold">
              + {s.name}
            </p>
          ))}
        </div>
      ))}
      <hr className="my-2 border-dashed border-black" />
      {order.deliveryFeeCents > 0 ? <p>Livraison : {formatEuros(order.deliveryFeeCents)}</p> : null}
      {order.rewardCents > 0 ? <p>Pizza offerte : -{formatEuros(order.rewardCents)}</p> : null}
      <p className="text-base font-bold">TOTAL {formatEuros(order.totalCents)}</p>
      <p className="mt-1 text-base font-bold">{toCollect ? "À ENCAISSER" : "PAYÉ EN LIGNE"}</p>
      <hr className="my-2 border-dashed border-black" />
      {order.mode === "DELIVERY" ? (
        <>
          <div data-courier-url={courierUrl(order.id)} className="flex flex-col items-center">
            {/* Quiet zone: scanners want about 4 modules of white around the code. */}
            <div className="bg-white p-3">
              <QRCode value={courierUrl(order.id)} size={113} level="M" />
            </div>
            <p className="mt-1 font-bold">Livreur : scanne en partant</p>
          </div>
          <hr className="my-2 border-dashed border-black" />
        </>
      ) : null}
      <p className="text-center">Merci et à bientôt</p>
    </div>
  );
}
