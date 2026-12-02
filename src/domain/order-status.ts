import type { FulfillmentMode, OrderStatus } from "./types";

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "En attente de paiement",
  RECEIVED: "Reçue",
  IN_OVEN: "Au four",
  READY: "Prête",
  OUT_FOR_DELIVERY: "En livraison",
  COMPLETED: "Terminée",
  NOT_COLLECTED: "Non récupérée",
  CANCELLED: "Annulée",
  FAILED: "Paiement échoué",
};

export const TERMINAL_STATUSES: OrderStatus[] = ["COMPLETED", "NOT_COLLECTED", "CANCELLED", "FAILED"];

/** Transitions an admin can apply. RECEIVED and FAILED from PENDING_PAYMENT come from the payment webhook. */
export function nextStatuses(status: OrderStatus, mode: FulfillmentMode): OrderStatus[] {
  switch (status) {
    case "PENDING_PAYMENT":
      return ["CANCELLED"];
    case "RECEIVED":
      return ["IN_OVEN", "CANCELLED"];
    case "IN_OVEN":
      return mode === "PICKUP" ? ["READY", "CANCELLED"] : ["OUT_FOR_DELIVERY", "CANCELLED"];
    case "READY":
      return ["COMPLETED", "NOT_COLLECTED"];
    case "OUT_FOR_DELIVERY":
      return ["COMPLETED"];
    default:
      return [];
  }
}

export function trackingSteps(mode: FulfillmentMode): { status: OrderStatus; label: string }[] {
  return mode === "PICKUP"
    ? [
        { status: "RECEIVED", label: "Reçue" },
        { status: "IN_OVEN", label: "Au four" },
        { status: "READY", label: "Prête" },
        { status: "COMPLETED", label: "Récupérée" },
      ]
    : [
        { status: "RECEIVED", label: "Reçue" },
        { status: "IN_OVEN", label: "Au four" },
        { status: "OUT_FOR_DELIVERY", label: "En livraison" },
        { status: "COMPLETED", label: "Livrée" },
      ];
}

/** Label of the button that moves an order to `to`. */
export function actionLabel(to: OrderStatus, mode: FulfillmentMode): string {
  switch (to) {
    case "IN_OVEN":
      return "Mettre au four";
    case "READY":
      return "Prête";
    case "OUT_FOR_DELIVERY":
      return "Partie en livraison";
    case "COMPLETED":
      return mode === "PICKUP" ? "Récupérée" : "Livrée";
    case "NOT_COLLECTED":
      return "Non récupérée";
    case "CANCELLED":
      return "Annuler la commande";
    default:
      return to;
  }
}

/** Confirmation before cancelling; an order paid online is then refunded from its admin page. */
export function cancelConfirmText(paidOnline: boolean): string {
  return paidOnline
    ? "Annuler cette commande ? Elle a été payée en ligne : elle sera marquée « À rembourser », et tu pourras la rembourser depuis sa fiche."
    : "Annuler cette commande ? Le stock et la pizza offerte seront rendus.";
}
