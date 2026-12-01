import { expect, test } from "vitest";
import { formatParisTime } from "@/lib/time";
import { courierSmsText, isIos, smsHref } from "./courier";

test("the SMS gives the first name, the number, the Paris time and the tracking link", () => {
  expect(
    courierSmsText({
      firstName: "Léa",
      number: 1,
      slotTime: formatParisTime(new Date("2026-11-19T18:30:00Z")),
      trackingUrl: "https://ofrero.fr/suivi/abc",
    }),
  ).toBe(
    "Bonjour Léa, c'est O'Frero Pizza. Ton livreur vient de partir avec ta commande n°0001, il arrive vers 19:30. Suis-la ici : https://ofrero.fr/suivi/abc",
  );
});

test("the SMS link uses &body= on iOS and ?body= elsewhere, keeps the + and encodes the text", () => {
  expect(smsHref("+33612345678", "Zoé & Max", true)).toBe("sms:+33612345678&body=Zo%C3%A9%20%26%20Max");
  expect(smsHref("0612345678", "Salut", false)).toBe("sms:0612345678?body=Salut");
});

test("iPhone and iPad (desktop mode) count as iOS, Android does not", () => {
  expect(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe(true);
  expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true);
  expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
  expect(isIos("Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5)).toBe(false);
});
