import "server-only"

import { createClient } from "@supabase/supabase-js"
import { getSupabaseConfig, isSupabaseConfigured } from "@/lib/supabase/config"
import type { Product } from "@/lib/products"
import { PRODUCT_CATEGORIES } from "@/lib/products"

export async function getPublishedProducts(): Promise<{ products: Product[]; categories: string[]; error: string | null }> {
  if (!isSupabaseConfigured()) {
    return { products: [], categories: [...PRODUCT_CATEGORIES], error: "Our shop is being connected. Please contact us on WhatsApp for products and prices." }
  }

  try {
    const { url, publishableKey } = getSupabaseConfig()
    // Public requests never inherit an administrator's session. RLS is always applied.
    const supabase = createClient(url, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: (input, init) => fetch(input, {
          ...init,
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        }),
      },
    })
    const { data, error } = await supabase.from("products")
      .select("id,name,price_kobo,category,image_url,image_alt,is_active,sort_order,created_at,updated_at")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
    if (error) throw new Error("Catalog query failed")
    const { data: categoryRows } = await supabase
      .from("catalog_categories")
      .select("name")
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })
    const categories = categoryRows?.length
      ? categoryRows.map((row) => row.name)
      : [...PRODUCT_CATEGORIES]
    return { products: (data ?? []) as Product[], categories, error: null }
  } catch {
    // Never reintroduce deleted products or outdated prices through a hardcoded fallback.
    return { products: [], categories: [...PRODUCT_CATEGORIES], error: "We couldn’t load the products right now. Please refresh or contact us on WhatsApp." }
  }
}
