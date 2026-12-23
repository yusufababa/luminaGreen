"use client"

import Image from "next/image"
import { useEffect, useRef, useState, useTransition } from "react"

import { saveProductAction } from "@/app/admin/actions"
import { primaryButtonClass } from "@/lib/buttonStyles"
import { type CatalogCategory, type Product } from "@/lib/products"

const fieldClass = "mt-2 w-full rounded-xl border border-[#173c2a]/15 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[#248252] focus:ring-2 focus:ring-[#248252]/15 disabled:bg-[#f3f4f5]"

type Props = {
  product?: Product
  categories: CatalogCategory[]
  nextOrder: number
  onCancel: () => void
  onDirty: () => void
  onSavingChange: (saving: boolean) => void
  onSaved: (message: string) => void
}

export function ProductEditor({ product: initialProduct, categories, nextOrder, onCancel, onDirty, onSavingChange, onSaved }: Props) {
  // Keep the edited record/version together if the surrounding list refreshes.
  const [product] = useState(initialProduct)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string>()
  const [fileError, setFileError] = useState<string>()
  const [previewUrl, setPreviewUrl] = useState<string>()
  const editorRef = useRef<HTMLElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const preview = previewUrl ?? product?.image_url

  useEffect(() => {
    editorRef.current?.focus({ preventScroll: true })
    editorRef.current?.scrollIntoView({ behavior: "instant", block: "nearest" })
  }, [])

  useEffect(() => {
    return () => { if (previewUrl) URL.revokeObjectURL(previewUrl) }
  }, [previewUrl])

  return (
    <section ref={editorRef} tabIndex={-1} aria-labelledby="product-editor-heading" className="scroll-mt-6 rounded-[1.6rem] border border-[#173c2a]/10 bg-white p-5 shadow-[0_16px_55px_rgba(24,51,40,0.04)] outline-none sm:p-7">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h2 id="product-editor-heading" className="font-display text-2xl font-semibold tracking-[-0.035em]">{product ? "Edit product" : "New product"}</h2>
          <p className="mt-1 text-xs leading-5 text-[#79847e]">{product ? "Keep the details current." : "A new addition to your shop."}</p>
        </div>
        <button type="button" onClick={onCancel} disabled={pending} className="rounded-full border border-[#173c2a]/15 px-3 py-1.5 text-xs font-semibold hover:bg-[#f3f4f5] disabled:opacity-50">Cancel</button>
      </div>

      <form onChange={onDirty} onSubmit={(event) => {
        event.preventDefault()
        if (pending || fileError) return
        const data = new FormData(event.currentTarget)
        setError(undefined)
        onSavingChange(true)
        startTransition(async () => {
          try {
            const result = await saveProductAction({}, data)
            if (result.error) setError(result.error)
            else if (result.success) onSaved(result.success)
            else setError("The product wasn’t saved. Please try again.")
          } catch {
            setError("The product wasn’t saved. Check your connection and try again.")
          } finally {
            onSavingChange(false)
          }
        })
      }}>
        {product && <input type="hidden" name="id" value={product.id} />}
        {product && <input type="hidden" name="updated_at" value={product.updated_at} />}
        <fieldset disabled={pending} className="space-y-5 disabled:opacity-65">
          <legend className="sr-only">Product details</legend>
          <div>
            <label htmlFor="product-name" className="text-sm font-semibold">Product name</label>
            <input id="product-name" name="name" required maxLength={120} defaultValue={product?.name ?? ""} placeholder="e.g. Scrubbing Set" className={fieldClass} autoComplete="off" />
          </div>
          <div className="grid gap-4 min-[400px]:grid-cols-2">
            <div>
              <label htmlFor="product-price" className="text-sm font-semibold">Price (₦)</label>
              <input id="product-price" name="price" type="number" inputMode="decimal" required min="0.01" max="999999999.99" step="0.01" defaultValue={product ? product.price_kobo / 100 : ""} placeholder="6000" className={fieldClass} />
            </div>
            <div>
              <label htmlFor="product-order" className="text-sm font-semibold">Display order</label>
              <input id="product-order" name="sort_order" type="number" inputMode="numeric" required min="0" max="1000000" step="1" defaultValue={product?.sort_order ?? nextOrder} aria-describedby="order-help" className={fieldClass} />
            </div>
          </div>
          <p id="order-help" className="-mt-3 text-xs leading-5 text-[#79847e]">Lower display numbers appear first in the shop.</p>
          <div>
            <label htmlFor="product-category" className="text-sm font-semibold">Category</label>
            <select id="product-category" name="category" required defaultValue={product?.category ?? categories[0]?.name} className={fieldClass}>
              {categories.map((category) => <option key={category.id || category.name} value={category.name}>{category.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="product-image" className="text-sm font-semibold">Product picture</label>
            <div className="relative mt-2 flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl border border-[#173c2a]/10 bg-[#f8f9f8]">
              {preview ? <Image src={preview} alt="Product picture preview" fill sizes="(max-width: 1024px) 90vw, 380px" className="object-contain p-5" unoptimized={preview.startsWith("blob:")} /> : <p className="px-6 text-center text-sm text-[#79847e]">Your product picture will appear here.</p>}
            </div>
            <input ref={fileInputRef} id="product-image" name="image" type="file" accept="image/jpeg,image/png,image/webp" required={!product} aria-describedby={fileError ? "image-help image-error" : "image-help"} aria-invalid={Boolean(fileError)} className="mt-3 w-full text-xs text-[#62716a] file:mr-3 file:rounded-full file:border file:border-[#173c2a]/15 file:bg-white file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[#183328] hover:file:bg-[#f3f4f5]" onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              if (!file) { setPreviewUrl(undefined); setFileError(undefined); return }
              if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024) {
                setFileError("Choose a JPG, PNG or WebP picture smaller than 3 MB.")
                setPreviewUrl(undefined)
                event.currentTarget.value = ""
                return
              }
              setFileError(undefined)
              setPreviewUrl(URL.createObjectURL(file))
            }} />
            <p id="image-help" className="mt-2 text-xs leading-5 text-[#79847e]">JPG, PNG or WebP · up to 3 MB.{product ? " Leave unchanged to keep the current picture." : " A picture is required."}</p>
            {fileError && <p id="image-error" role="alert" className="mt-2 text-xs text-red-700">{fileError}</p>}
            {product && (previewUrl || fileError) && <button type="button" onClick={() => {
              if (fileInputRef.current) fileInputRef.current.value = ""
              setPreviewUrl(undefined)
              setFileError(undefined)
            }} className="mt-2 text-xs font-semibold underline underline-offset-4">Keep current picture</button>}
          </div>
          <div>
            <label htmlFor="product-image-alt" className="text-sm font-semibold">Picture description</label>
            <textarea id="product-image-alt" name="image_alt" required maxLength={240} rows={2} defaultValue={product?.image_alt ?? ""} placeholder="Briefly describe what the picture shows" aria-describedby="alt-help" className={`${fieldClass} resize-y`} />
            <p id="alt-help" className="mt-1 text-xs leading-5 text-[#79847e]">Helps customers using screen readers understand the picture.</p>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#173c2a]/10 bg-[#f8f9f9] p-4">
            <input name="is_active" type="checkbox" defaultChecked={product?.is_active ?? true} className="mt-0.5 size-4 accent-[#0D8E4B]" />
            <span><span className="block text-sm font-semibold">Visible in the shop</span><span className="mt-1 block text-xs leading-5 text-[#79847e]">Uncheck to save it privately until you’re ready.</span></span>
          </label>
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-800">{error}</p>}
          <button type="submit" disabled={pending || Boolean(fileError)} className={`${primaryButtonClass} w-full px-5 py-3.5 text-sm`}>{pending ? "Saving product…" : product ? "Save changes" : "Add product"}</button>
        </fieldset>
      </form>
    </section>
  )
}
