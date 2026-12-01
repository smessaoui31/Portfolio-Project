"use client";

import { useState } from "react";
import { categoryAnchor as anchor } from "@/lib/anchors";
import type { MenuCategory, MenuProduct } from "@/server/catalog";
import { CategoryChips } from "./CategoryChips";
import { ProductRow } from "./ProductRow";
import { ProductSheet } from "./ProductSheet";

const BOTTLE_OFFER = "3 pizzas Large à emporter : une bouteille 1,5 L offerte.";

export function MenuList({ categories }: { categories: MenuCategory[] }) {
  const [selected, setSelected] = useState<MenuProduct | null>(null);
  const [open, setOpen] = useState(false);
  const firstPizzaCategoryId = categories.find((c) => c.isPizza)?.id;

  function select(product: MenuProduct) {
    setSelected(product);
    setOpen(true);
  }

  return (
    <>
      <nav aria-label="Catégories" className="sticky top-16 z-20 -mx-4 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur-md md:-mx-6 md:px-6">
        <CategoryChips items={categories.map((c) => ({ label: c.name, href: `#${anchor(c.name)}` }))} />
      </nav>

      {categories.map((c) => (
        <section key={c.id} id={anchor(c.name)} className="scroll-mt-32 pt-10">
          {c.id === firstPizzaCategoryId ? (
            <p className="mb-4 rounded-2xl border border-ember/40 px-4 py-3 text-sm text-fg">{BOTTLE_OFFER}</p>
          ) : null}
          <h2 className="font-display text-4xl md:text-5xl">{c.name}</h2>
          <div className="mt-4 grid gap-x-10 md:grid-cols-2">
            {c.products.map((p) => (
              <ProductRow key={p.id} product={p} onSelect={select} />
            ))}
          </div>
        </section>
      ))}

      <ProductSheet key={selected?.id ?? "none"} product={selected} open={open} onOpenChange={setOpen} />
    </>
  );
}
