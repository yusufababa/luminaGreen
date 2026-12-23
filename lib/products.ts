export const PRODUCT_CATEGORIES = ["Cleaning", "Waste & bins", "Safety"] as const

export type ProductCategory = string

export type CatalogCategory = {
  id: string
  name: string
  sort_order: number
}

export type Product = {
  id: string
  name: string
  price_kobo: number
  category: ProductCategory
  image_url: string
  image_alt: string
  is_active: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

const nairaFormatter = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

export function formatPrice(priceKobo: number) {
  return nairaFormatter.format(priceKobo / 100)
}
