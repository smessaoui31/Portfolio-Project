"use client";

import Link from "next/link";
import { CategoryChips } from "@/components/menu/CategoryChips";
import { ProductRow } from "@/components/menu/ProductRow";
import type { MenuProduct } from "@/server/catalog";
import { useOpenProduct } from "./ProductSheetProvider";

export function MenuPreview({ products, categories }: { products: MenuProduct[]; categories: { name: string; href: string }[] }) {
  const openProduct = useOpenProduct();
  return (
    <section aria-labelledby="carte-titre" className="mx-auto max-w-6xl px-4 py-14 md:px-6 md:py-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="carte-titre" className="font-display text-5xl md:text-6xl">La carte</h2>
          <p className="mt-2 text-muted-2">Toute l&apos;année, au feu de bois.</p>
        </div>
        <CategoryChips
          items={categories.map((c) => ({ label: c.name, href: c.href }))}
          className="-mx-4 max-w-[calc(100%+2rem)] px-4 md:mx-0 md:max-w-full md:px-0"
        />
      </div>
      <div className="mt-6 grid gap-x-10 md:grid-cols-2 lg:grid-cols-3">
        {products.map((p) => (
          <ProductRow key={p.id} product={p} onSelect={openProduct} />
        ))}
      </div>
      <Link
        href="/carte"
        className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-fg underline-offset-4 hover:underline"
      >
        Voir toute la carte
        <span aria-hidden>→</span>
      </Link>
    </section>
  );
}
