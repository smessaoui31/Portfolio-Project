import { SITE } from "@/lib/site";

/** Message the courier sends to the customer when leaving. */
export function courierSmsText(o: { firstName: string; number: number; slotTime: string; trackingUrl: string }): string {
  const number = String(o.number).padStart(4, "0");
  return `Bonjour ${o.firstName}, c'est ${SITE.name}. Ton livreur vient de partir avec ta commande n°${number}, il arrive vers ${o.slotTime}. Suis-la ici : ${o.trackingUrl}`;
}

/** `sms:` link with a prefilled body. iOS reads the body after `&`, other phones after `?`. */
export function smsHref(phone: string, body: string, ios: boolean): string {
  return `sms:${phone}${ios ? "&" : "?"}body=${encodeURIComponent(body)}`;
}

/** iPhone, iPod, or an iPad, which reports itself as a Mac with a touch screen. */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (userAgent.includes("Macintosh") && maxTouchPoints > 1);
}
