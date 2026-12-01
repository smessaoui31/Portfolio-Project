import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProductForm, type ProductFormValue } from "@/components/admin/ProductForm";
import { getProductAdmin, listCategoriesAdmin, listSupplementsAdmin } from "@/server/admin/catalog";
import { listPublicImages } from "@/server/admin/images";
import { listOptionGroupsAdmin } from "@/server/admin/options";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Produit" };

const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export default async function AdminProductPage({ params }: PageProps<"/admin/produits/[id]">) {
  await requireAdmin();
  await connection();
  const { id } = await params;
  const [categories, supplements, groups, images] = await Promise.all([
    listCategoriesAdmin(),
    listSupplementsAdmin(),
    listOptionGroupsAdmin(),
    listPublicImages(),
  ]);

  let initial: ProductFormValue = {
    name: "",
    description: "",
    price: "",
    discountPercent: "0",
    categoryId: categories.find((c) => c.isPizza)?.id ?? "",
    imageUrl: "",
    isAvailable: true,
    stock: "",
    isEditionOnly: false,
    supplementIds: [],
    optionGroups: [],
  };
  if (id !== "nouveau") {
    const product = await getProductAdmin(id);
    if (!product) notFound();
    initial = {
      id: product.id,
      name: product.name,
      description: product.description ?? "",
      price: euros(product.priceCents),
      discountPercent: String(product.discountPercent),
      categoryId: product.categoryId ?? "",
      imageUrl: product.imageUrl ?? "",
      isAvailable: product.isAvailable,
      stock: product.stockQuantity === null ? "" : String(product.stockQuantity),
      isEditionOnly: product.isEditionOnly,
      supplementIds: product.supplements.map((s) => s.supplementId),
      optionGroups: product.optionGroups.map((s) => ({ id: s.id, groupId: s.groupId, label: s.label ?? "" })),
    };
  }

  return (
    <>
      <Link href="/admin/produits" className="text-sm text-muted-2 hover:text-fg max-md:inline-flex max-md:min-h-11 max-md:min-w-11 max-md:items-center">
        ← Produits
      </Link>
      <h1 className="font-display mt-4 mb-8 text-5xl">{id === "nouveau" ? "Nouveau produit" : initial.name}</h1>
      <ProductForm
        initial={initial}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
        supplements={supplements.map((s) => ({ id: s.id, name: s.name, priceCents: s.priceCents }))}
        groups={groups.map((g) => ({ id: g.id, name: g.name }))}
        images={images}
      />
    </>
  );
}
