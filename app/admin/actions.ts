"use server"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { isSupabaseConfigured } from "@/lib/supabase/config"
import { createServerSupabase } from "@/lib/supabase/server"

export type ActionResult = { error?: string; success?: string }

const BUCKET = "product-images"
const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

class AdminActionError extends Error {}

function text(formData: FormData, field: string) {
  const value = formData.get(field)
  return typeof value === "string" ? value.trim() : ""
}

function requireId(id: string) {
  if (!UUID.test(id)) throw new AdminActionError("This product could not be identified. Refresh the page and try again.")
  return id
}

function actionError(error: unknown): ActionResult {
  return { error: error instanceof AdminActionError ? error.message : "We could not complete that change. Check your connection and try again." }
}

async function requireAdministrator() {
  if (!isSupabaseConfigured()) throw new AdminActionError("Supabase is not configured yet.")
  const supabase = await createServerSupabase()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) throw new AdminActionError("Your session has expired. Sign in again to continue.")

  const { data: allowed, error: permissionError } = await supabase.rpc("is_catalog_admin")
  if (permissionError) throw new AdminActionError("The product database is not ready. Complete the Supabase setup before making changes.")
  if (allowed !== true) throw new AdminActionError("This account does not have permission to manage products.")
  return { supabase, user }
}

function refreshCatalog() {
  revalidatePath("/products")
  revalidatePath("/admin")
}

export async function addCategoryAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireAdministrator()
    const name = text(formData, "name")
    if (name.length < 2 || name.length > 60) {
      throw new AdminActionError("Use a category name between 2 and 60 characters.")
    }
    const { data: existing } = await supabase
      .from("catalog_categories")
      .select("id")
      .ilike("name", name)
      .maybeSingle()
    if (existing) throw new AdminActionError("That category already exists.")

    const { data: highest } = await supabase
      .from("catalog_categories")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle()
    const sortOrder = Math.min(1000000, (highest?.sort_order ?? -1) + 1)
    const { error } = await supabase.from("catalog_categories").insert({ name, sort_order: sortOrder })
    if (error) throw new AdminActionError("The category could not be added. Refresh and try again.")
    refreshCatalog()
    return { success: `${name} was added as a category.` }
  } catch (error) {
    return actionError(error)
  }
}

export async function updateCategoryAction(formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireAdministrator()
    const id = requireId(text(formData, "id"))
    const name = text(formData, "name")
    if (name.length < 2 || name.length > 60) {
      throw new AdminActionError("Use a category name between 2 and 60 characters.")
    }
    const { data: existingCategory, error: existingError } = await supabase
      .from("catalog_categories")
      .select("name")
      .eq("id", id)
      .maybeSingle()
    if (existingError || !existingCategory) {
      throw new AdminActionError("This category could not be found. Refresh and try again.")
    }
    if (existingCategory.name !== name) {
      const { data: duplicate } = await supabase
        .from("catalog_categories")
        .select("id")
        .ilike("name", name)
        .neq("id", id)
        .maybeSingle()
      if (duplicate) throw new AdminActionError("That category already exists.")
    }

    const { error: updateError } = await supabase
      .from("catalog_categories")
      .update({ name })
      .eq("id", id)
    if (updateError) throw new AdminActionError("The category could not be updated. Refresh and try again.")

    if (existingCategory.name !== name) {
      const { error: productUpdateError } = await supabase
        .from("products")
        .update({ category: name })
        .eq("category", existingCategory.name)
      if (productUpdateError) {
        throw new AdminActionError("The category name changed, but product labels could not be updated. Refresh and try again.")
      }
    }
    refreshCatalog()
    return { success: `Category renamed to ${name}.` }
  } catch (error) {
    return actionError(error)
  }
}

export async function deleteCategoryAction(formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireAdministrator()
    const id = requireId(text(formData, "id"))
    const { data: category, error: categoryError } = await supabase
      .from("catalog_categories")
      .select("name")
      .eq("id", id)
      .maybeSingle()
    if (categoryError || !category) {
      throw new AdminActionError("This category could not be found. Refresh and try again.")
    }
    const { count, error: countError } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category", category.name)
    if (countError) throw new AdminActionError("We could not check whether this category is in use.")
    if ((count ?? 0) > 0) {
      throw new AdminActionError(`Cannot delete ${category.name} because ${count} ${count === 1 ? "product uses" : "products use"} it. Move or delete those products first.`)
    }
    const { error } = await supabase
      .from("catalog_categories")
      .delete()
      .eq("id", id)
    if (error) throw new AdminActionError("The category could not be deleted. Refresh and try again.")
    refreshCatalog()
    return { success: `${category.name} was deleted.` }
  } catch (error) {
    return actionError(error)
  }
}

export async function loginAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  if (!isSupabaseConfigured()) return { error: "Add your Supabase project URL and publishable key to the environment first." }
  const email = text(formData, "email")
  const password = formData.get("password")
  if (!email || email.length > 254 || !email.includes("@") || typeof password !== "string" || !password || password.length > 4096) {
    return { error: "Enter your administrator email and password." }
  }

  try {
    const supabase = await createServerSupabase()
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { error: "Could not sign in. Check your email and password, or try again shortly." }
    const { data: allowed, error: permissionError } = await supabase.rpc("is_catalog_admin")
    if (permissionError || allowed !== true) {
      await supabase.auth.signOut({ scope: "local" })
      return { error: permissionError
        ? "Your account signed in, but the product database needs setup. Run supabase/setup.sql and approve the admin account."
        : "This account has not been approved to manage products. Contact the project owner." }
    }
  } catch {
    return { error: "The sign-in service is unavailable. Please try again shortly." }
  }
  redirect("/admin")
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabase()
    await supabase.auth.signOut({ scope: "local" })
  }
  redirect("/admin/login")
}

export async function saveProductAction(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  let uploadedPath: string | undefined
  let mutationAttempted = false
  let storage: Awaited<ReturnType<typeof createServerSupabase>>["storage"] | undefined

  try {
    const { supabase, user } = await requireAdministrator()
    storage = supabase.storage
    const id = text(formData, "id")
    if (id) requireId(id)
    const expectedVersion = text(formData, "updated_at")
    if (id && (!expectedVersion || !Number.isFinite(Date.parse(expectedVersion)))) {
      throw new AdminActionError("Refresh the product before editing it.")
    }
    const name = text(formData, "name")
    const category = text(formData, "category")
    const price = text(formData, "price")
    const imageAlt = text(formData, "image_alt")
    const order = text(formData, "sort_order")

    if (name.length < 2 || name.length > 120) throw new AdminActionError("Use a product name between 2 and 120 characters.")
    if (category.length < 1 || category.length > 60) throw new AdminActionError("Choose a valid product category.")
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(price)) throw new AdminActionError("Enter a valid naira price with no more than two decimal places.")
    const [whole, fraction = ""] = price.split(".")
    const priceKobo = Number(whole) * 100 + Number(fraction.padEnd(2, "0"))
    if (priceKobo <= 0 || priceKobo > 100_000_000_000) throw new AdminActionError("The price must be greater than zero and below ₦1 billion.")
    if (!imageAlt || imageAlt.length > 240) throw new AdminActionError("Add a short image description, up to 240 characters.")
    if (!/^\d{1,7}$/.test(order) || Number(order) > 1_000_000) throw new AdminActionError("Display order must be a whole number between 0 and 1,000,000.")

    let imageUrl = ""
    if (id) {
      const { data: existing, error } = await supabase.from("products").select("image_url").eq("id", id).maybeSingle()
      if (error || !existing) throw new AdminActionError("This product is no longer available. Refresh the list before editing.")
      imageUrl = existing.image_url
    }

    const file = formData.get("image")
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_IMAGE_BYTES) throw new AdminActionError("Choose an image smaller than 3 MB.")
      const formats: Record<string, string> = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" }
      if (!formats[file.type]) throw new AdminActionError("Upload a JPEG, PNG or WebP image.")
      // Native image dependencies must not be loaded by sign-in or text-only edits.
      const sharp = await import("sharp").then((module) => module.default).catch(() => {
        throw new AdminActionError("Image uploads are temporarily unavailable. Please contact the site administrator.")
      })
      let optimized: Buffer
      try {
        const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 24_000_000, failOn: "error" })
        const metadata = await image.metadata()
        if (metadata.format !== formats[file.type] || (metadata.pages ?? 1) > 1) throw new Error("Unsupported image")
        optimized = await image.rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer()
      } catch {
        throw new AdminActionError("This image cannot be processed. Use a valid, non-animated JPEG, PNG or WebP under 24 megapixels.")
      }
      if (optimized.length > MAX_IMAGE_BYTES) throw new AdminActionError("The image is too large. Please choose a smaller image.")
      uploadedPath = `${user.id}/${randomUUID()}.webp`
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(uploadedPath, optimized, {
        contentType: "image/webp", cacheControl: "31536000", upsert: false,
      })
      if (uploadError) {
        uploadedPath = undefined
        throw new AdminActionError("The image could not be uploaded. Check that the product-images storage bucket is configured, then try again.")
      }
      imageUrl = supabase.storage.from(BUCKET).getPublicUrl(uploadedPath).data.publicUrl
    }
    if (!imageUrl) throw new AdminActionError("Choose a product image before saving.")

    const values = {
      name, category, price_kobo: priceKobo, image_url: imageUrl, image_alt: imageAlt,
      sort_order: Number(order), is_active: formData.get("is_active") === "on",
    }
    const mutation = id
      ? supabase.from("products").update(values).eq("id", id).eq("updated_at", expectedVersion)
      : supabase.from("products").insert(values)
    mutationAttempted = true
    const { data: saved, error: saveError } = await mutation.select("id").single()
    if (saveError || !saved) throw new AdminActionError("We could not confirm the save. The product may have changed in another tab. Refresh the list before trying again.")

    uploadedPath = undefined // Committed: never remove an image referenced by a saved product.
    refreshCatalog()
    return { success: id ? "Product updated." : "Product added." }
  } catch (error) {
    if (uploadedPath && storage && !mutationAttempted) {
      // A timed-out write may have committed. Retain its image rather than risk
      // breaking a saved product; only clean up before any write was attempted.
      await storage.from(BUCKET).remove([uploadedPath]).catch(() => undefined)
    }
    return actionError(error)
  }
}

export async function deleteProductAction(formData: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireAdministrator()
    const id = requireId(text(formData, "id"))
    const { data, error } = await supabase.from("products").delete().eq("id", id).select("id").maybeSingle()
    if (error || !data) throw new AdminActionError("The product could not be deleted. Refresh the list and try again.")
    // Retain images: already-shared WhatsApp links must remain valid.
    refreshCatalog()
    return { success: "Product deleted." }
  } catch (error) {
    return actionError(error)
  }
}

export async function setProductVisibilityAction(id: string, isActive: boolean): Promise<ActionResult> {
  try {
    const { supabase } = await requireAdministrator()
    requireId(id)
    if (typeof isActive !== "boolean") throw new AdminActionError("Choose a valid visibility setting.")
    const { data, error } = await supabase.from("products").update({ is_active: isActive }).eq("id", id).select("id").maybeSingle()
    if (error || !data) throw new AdminActionError("Visibility could not be changed. Refresh the list and try again.")
    refreshCatalog()
    return { success: isActive ? "Product is now visible in the shop." : "Product hidden from the shop." }
  } catch (error) {
    return actionError(error)
  }
}
