"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";

const LINKS = [
  { href: "/admin", label: "Tableau de bord" },
  { href: "/admin/commandes", label: "Commandes" },
  { href: "/admin/produits", label: "Produits" },
  { href: "/admin/categories", label: "Catégories" },
  { href: "/admin/supplements", label: "Suppléments" },
  { href: "/admin/choix", label: "Choix" },
  { href: "/admin/editions", label: "Éditions" },
  { href: "/admin/votes", label: "Votes" },
  { href: "/admin/livraison", label: "Livraison" },
  { href: "/admin/horaires", label: "Horaires" },
  { href: "/admin/soirees", label: "Soirées" },
  { href: "/admin/fidelite", label: "Fidélité" },
  { href: "/admin/utilisateurs", label: "Utilisateurs" },
];

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <Image src="/logo.png" alt="" width={68} height={48} className="h-8 w-auto" />
      <span className="font-display text-xl">Admin</span>
    </div>
  );
}

/** The sections, then "Voir le site". Links are 44 px tall on phones, compact from 768px. */
function SectionLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));
  const classes = "flex min-h-11 items-center rounded-lg px-3 text-sm transition hover:bg-surface-2 hover:text-fg md:min-h-0 md:py-2";
  return (
    <ul className="flex flex-col gap-1">
      {LINKS.map((link) => (
        <li key={link.href}>
          <Link
            href={link.href}
            onClick={onNavigate}
            aria-current={active(link.href) ? "page" : undefined}
            className={`${classes} text-muted-2 aria-[current=page]:bg-surface-2 aria-[current=page]:text-fg`}
          >
            {link.label}
          </Link>
        </li>
      ))}
      <li className="mt-4 border-t border-line pt-4">
        <Link href="/" onClick={onNavigate} className={`${classes} text-muted`}>
          Voir le site
        </Link>
      </li>
    </ul>
  );
}

/** Phones: a bar with a "Menu" button that opens the sections in a sheet. From 768px: the sidebar. */
export function AdminNav() {
  const [open, setOpen] = useState(false);
  // From 768px the sidebar takes over: a tablet turned to landscape closes the menu.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const close = () => {
      if (wide.matches) setOpen(false);
    };
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, []);
  return (
    <div className="print:hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-2 md:hidden">
        <Brand />
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center rounded-xl border border-line-2 px-4 text-sm font-semibold"
        >
          Menu
        </button>
      </div>
      <Sheet open={open} onOpenChange={setOpen} title="Administration">
        <nav aria-label="Administration">
          <SectionLinks onNavigate={() => setOpen(false)} />
        </nav>
      </Sheet>

      <nav aria-label="Administration" className="hidden md:block">
        <div className="px-5 py-4">
          <Brand />
        </div>
        <div className="px-3 pb-6">
          <SectionLinks />
        </div>
      </nav>
    </div>
  );
}
