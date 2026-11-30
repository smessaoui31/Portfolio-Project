"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import QRCode from "react-qr-code";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "./auth-errors";

type Setup = { totpURI: string; secret: string; backupCodes: string[] };

/** Base32 key in groups of 4, easier to type into an app by hand. */
const grouped = (secret: string) => secret.match(/.{1,4}/g)?.join(" ") ?? secret;

/** Security page of an admin: turns on the authenticator app code (mandatory for the admin). */
export function TwoFactorSetup({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState("");
  const [activated, setActivated] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error: authError } = await authClient.twoFactor.enable({ password });
    setBusy(false);
    if (authError) return setError(authErrorMessage(authError));
    if (!data || !("totpURI" in data)) return setError("Une erreur est survenue. Réessaie.");
    const secret = new URL(data.totpURI).searchParams.get("secret") ?? "";
    setSetup({ totpURI: data.totpURI, secret, backupCodes: data.backupCodes });
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: authError } = await authClient.twoFactor.verifyTotp({ code: code.replace(/\s+/g, "") });
    if (authError) {
      setBusy(false);
      return setError(authErrorMessage(authError));
    }
    // Sessions opened before this point never gave a code: sign the other devices out.
    const { error: revokeError } = await authClient.revokeOtherSessions();
    setBusy(false);
    setActivated(true);
    if (revokeError) setError("Les autres appareils n'ont pas pu être déconnectés. Déconnecte-toi puis reconnecte-toi sur chacun d'eux.");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12 md:py-16">
      <h1 className="font-display text-5xl md:text-6xl">Sécurité</h1>

      {activated ? (
        <div className="mt-8 space-y-4">
          <p className="rounded-xl border border-line bg-surface/60 p-4 font-semibold">Double authentification activée</p>
          {error ? (
            <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <p className="text-sm text-muted-2">
            Chaque connexion à ce compte demandera le code de ton application. Si tu perds ton téléphone, utilise un code de secours. Si tu
            les as perdus aussi, demande à la personne qui gère le serveur de lancer <code>npm run admin:reset-2fa</code>.
          </p>
          <ButtonLink href="/admin" size="lg" className="w-full">
            Aller à l&apos;admin
          </ButtonLink>
        </div>
      ) : setup ? (
        <form onSubmit={confirm} className="mt-8 space-y-6">
          <section className="space-y-3">
            <h2 className="text-xs uppercase tracking-[0.16em] text-muted">1. Scanne ce code</h2>
            <p className="text-sm text-muted-2">Avec une application d&apos;authentification (Google Authenticator, Mots de passe de l&apos;iPhone…).</p>
            <div className="w-fit rounded-xl bg-white p-4">
              <QRCode value={setup.totpURI} size={176} />
            </div>
            <p className="text-sm text-muted-2">
              Pas d&apos;appareil photo ? Saisis cette clé dans l&apos;application :{" "}
              <code aria-label="Clé de configuration" className="break-all font-semibold text-fg">
                {grouped(setup.secret)}
              </code>
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-xs uppercase tracking-[0.16em] text-muted">2. Range tes codes de secours</h2>
            <p className="text-sm text-muted-2">Imprime-les ou note-les à l&apos;abri. Chacun remplace une fois le code de l&apos;application.</p>
            <ul aria-label="Codes de secours" className="grid grid-cols-2 gap-2 font-mono text-sm">
              {setup.backupCodes.map((c) => (
                <li key={c} className="rounded-lg border border-line px-3 py-2">
                  {c}
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-xs uppercase tracking-[0.16em] text-muted">3. Confirme</h2>
            <Field label="Code à 6 chiffres">
              {(p) => (
                <Input {...p} inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} required />
              )}
            </Field>
            {error ? (
              <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
                {error}
              </p>
            ) : null}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? "Vérification…" : "Activer"}
            </Button>
          </section>
        </form>
      ) : (
        <form onSubmit={start} className="mt-8 space-y-4">
          <p className="text-muted-2">
            Pour protéger l&apos;admin, chaque connexion demande, en plus du mot de passe, un code à 6 chiffres affiché par une application sur
            ton téléphone. Commence par confirmer ton mot de passe.
          </p>
          <Field label="Mot de passe">
            {(p) => (
              <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            )}
          </Field>
          {error ? (
            <p role="alert" className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? "Préparation…" : "Continuer"}
          </Button>
          <p className="text-sm text-muted-2">
            <Link href="/compte" className="underline-offset-4 hover:text-fg hover:underline">
              Retour au compte
            </Link>
          </p>
        </form>
      )}
    </div>
  );
}
