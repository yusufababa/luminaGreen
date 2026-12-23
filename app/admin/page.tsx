import Link from "next/link"

import { signOutAction } from "@/app/admin/actions"
import { ProductManager } from "@/components/admin/ProductManager"
import { getAdminContext } from "@/lib/admin"
import type { Product } from "@/lib/products"
import { PRODUCT_CATEGORIES } from "@/lib/products"

export const dynamic = "force-dynamic"

export default async function AdminPage() {
  const context = await getAdminContext()

  if (context.error) {
    return (
      <div className="mx-auto flex min-h-screen w-[92%] max-w-xl items-center py-12">
        <section className="w-full rounded-[2rem] border border-[#173c2a]/10 bg-white p-8 sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#62716a]">Lumina Green 360 · Admin</p>
          <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">One more step.</h1>
          <p role="alert" className="mt-4 text-sm leading-7 text-[#62716a]">{context.error}</p>
          <p className="mt-3 text-sm leading-7 text-[#62716a]">Your project owner can complete access setup using <code>docs/admin-setup.md</code>.</p>
          <div className="mt-7 flex flex-wrap items-center gap-5 text-sm font-semibold">
            <form action={signOutAction}><button className="rounded-full border border-[#173c2a]/15 px-5 py-2.5 hover:bg-[#f3f4f5]" type="submit">Sign out</button></form>
            <Link href="/products" className="underline underline-offset-4">Back to shop</Link>
          </div>
        </section>
      </div>
    )
  }

  const { data, error } = await context.supabase
    .from("products")
    .select("id,name,price_kobo,category,image_url,image_alt,is_active,sort_order,created_at,updated_at")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })

  const { data: categoryRows } = await context.supabase
    .from("catalog_categories")
    .select("id,name,sort_order")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true })
  const categories = categoryRows?.length
    ? categoryRows.map((row) => ({ id: row.id, name: row.name, sort_order: row.sort_order }))
    : PRODUCT_CATEGORIES.map((name, index) => ({ id: "", name, sort_order: index * 10 }))

  return <ProductManager products={(data ?? []) as Product[]} categories={categories} email={context.user.email ?? "Administrator"} loadError={error ? "We couldn’t load your products. Check the Supabase setup and connection, then try again." : undefined} />
}
