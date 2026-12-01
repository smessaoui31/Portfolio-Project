"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { isIos, smsHref } from "@/domain/courier";

const noSubscribe = () => () => {};

/**
 * One tap: the phone opens its SMS app with the message ready, and the order goes out for delivery.
 * The link stays inert until the page is ready, so the SMS never leaves without the departure request.
 * That request uses keepalive so it still completes while the SMS app takes the screen.
 */
export function DepartLink({
  token,
  phone,
  body,
  firstName,
  departed,
}: {
  token: string;
  phone: string;
  body: string;
  firstName: string;
  departed: boolean;
}) {
  const router = useRouter();
  const ready = useSyncExternalStore(noSubscribe, () => true, () => false);
  const ios = useSyncExternalStore(noSubscribe, () => isIos(navigator.userAgent, navigator.maxTouchPoints), () => false);
  const [failed, setFailed] = useState(false);

  function leave() {
    if (departed) return;
    setFailed(false);
    fetch(`/api/livreur/${token}/depart`, { method: "POST", keepalive: true })
      .then((res) => {
        // 409: the order changed meanwhile (cancelled, delivered): the refreshed page shows its state.
        if (res.ok || res.status === 409) router.refresh();
        else setFailed(true);
      })
      .catch(() => setFailed(true));
  }

  return (
    <div className="space-y-2">
      <a
        href={ready ? smsHref(phone, body, ios) : undefined}
        aria-disabled={!ready}
        onClick={leave}
        className={buttonClasses(departed ? "secondary" : "cream", "lg", "h-14 w-full text-lg")}
      >
        {departed ? "Renvoyer le SMS" : `Je pars, prévenir ${firstName}`}
      </a>
      {failed ? (
        <p role="alert" className="text-center text-sm font-semibold text-danger">
          Le départ n&apos;a pas été enregistré. Appuie à nouveau sur le bouton.
        </p>
      ) : null}
      {departed ? null : (
        <p className="text-center text-xs text-muted-2">Ton appli SMS s&apos;ouvre avec le message prêt. Tu n&apos;as plus qu&apos;à envoyer.</p>
      )}
    </div>
  );
}
