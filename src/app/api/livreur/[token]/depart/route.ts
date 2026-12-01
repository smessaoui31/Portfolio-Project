import { COURIER_ACTOR, courierOrderId } from "@/server/courier";
import { startDelivery } from "@/server/lifecycle";

const NO_STORE = { "Cache-Control": "no-store" };

/** The courier tapped "Je pars": the order goes out for delivery. No login, the signed link is the key. */
export async function POST(_request: Request, ctx: RouteContext<"/api/livreur/[token]/depart">): Promise<Response> {
  const { token } = await ctx.params;
  const orderId = courierOrderId(token);
  if (!orderId) return Response.json({ error: "Commande introuvable" }, { status: 404, headers: NO_STORE });

  const result = await startDelivery(orderId, COURIER_ACTOR);
  if (result.ok) return Response.json({ ok: true }, { headers: NO_STORE });
  if (result.error === "NOT_FOUND") return Response.json({ error: "Commande introuvable" }, { status: 404, headers: NO_STORE });
  return Response.json({ error: "Cette commande ne peut pas partir en livraison" }, { status: 409, headers: NO_STORE });
}
