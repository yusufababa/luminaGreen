"use client"

import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState, useTransition } from "react"
import { useFormStatus } from "react-dom"

import { addCategoryAction, deleteCategoryAction, deleteProductAction, setProductVisibilityAction, signOutAction, updateCategoryAction } from "@/app/admin/actions"
import { ProductEditor } from "@/components/admin/ProductEditor"
import { primaryButtonClass } from "@/lib/buttonStyles"
import { formatPrice, type CatalogCategory, type Product } from "@/lib/products"

const secondaryButton = "rounded-full border border-[#173c2a]/15 bg-white px-4 py-2 text-xs font-semibold transition hover:border-[#248252] hover:bg-[#f8faf9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#248252] disabled:pointer-events-none disabled:opacity-45"
const filterClass = "min-h-11 rounded-xl border border-[#173c2a]/15 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#248252] focus:ring-2 focus:ring-[#248252]/15"

type Props = { products: Product[]; categories: CatalogCategory[]; email: string; loadError?: string }

function SignOutButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus()
  return <button type="submit" disabled={disabled || pending} className={secondaryButton}>{pending ? "Signing out…" : "Sign out"}</button>
}

export function ProductManager({ products, categories, email, loadError }: Props) {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("All")
  const [visibility, setVisibility] = useState("All")
  const [editor, setEditor] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [editorBusy, setEditorBusy] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string }>()
  const [pendingAction, setPendingAction] = useState<string>()
  const [categoryFormOpen, setCategoryFormOpen] = useState(false)
  const [categoryName, setCategoryName] = useState("")
  const [categoryEditing, setCategoryEditing] = useState<CatalogCategory | null>(null)
  const [categoryDeleteId, setCategoryDeleteId] = useState<string | null>(null)
  const [categoryBusy, setCategoryBusy] = useState(false)
  const [pending, startTransition] = useTransition()
  const busy = pending || editorBusy
  const editingProduct = products.find((product) => product.id === editor)
  const publishedCount = products.filter((product) => product.is_active).length
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const visibleProducts = products.filter((product) =>
    product.name.toLocaleLowerCase().includes(normalizedQuery) &&
    (category === "All" || product.category === category) &&
    (visibility === "All" || (visibility === "Published" ? product.is_active : !product.is_active)),
  )
  const nextOrder = Math.min(1000000, products.reduce((max, product) => Math.max(max, product.sort_order), -1) + 1)

  useEffect(() => {
    if (!dirty) return
    const preventClose = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", preventClose)
    return () => window.removeEventListener("beforeunload", preventClose)
  }, [dirty])

  const changeEditor = (id: string | null) => {
    if (busy) return false
    if (dirty && !window.confirm("Discard your unsaved product changes?")) return false
    setEditor(id)
    setDirty(false)
    setDeleteId(null)
    return true
  }

  const toggleVisibility = (product: Product) => {
    if (busy) return
    setMessage(undefined)
    setPendingAction(product.id)
    startTransition(async () => {
      try {
        const result = await setProductVisibilityAction(product.id, !product.is_active)
        if (result.error) setMessage({ kind: "error", text: result.error })
        else {
          setMessage({ kind: "success", text: product.is_active ? `${product.name} is now hidden from the shop.` : `${product.name} is now visible in the shop.` })
          router.refresh()
        }
      } catch {
        setMessage({ kind: "error", text: "Couldn’t update visibility. Check your connection and try again." })
      } finally { setPendingAction(undefined) }
    })
  }

  const deleteProduct = (product: Product) => {
    if (busy) return
    const data = new FormData()
    data.set("id", product.id)
    setMessage(undefined)
    setPendingAction(product.id)
    startTransition(async () => {
      try {
        const result = await deleteProductAction(data)
        if (result.error) setMessage({ kind: "error", text: result.error })
        else {
          setDeleteId(null)
          setMessage({ kind: "success", text: `${product.name} was deleted from the catalogue.` })
          router.refresh()
        }
      } catch {
        setMessage({ kind: "error", text: "Couldn’t delete the product. Check your connection and try again." })
      } finally { setPendingAction(undefined) }
    })
  }

  return (
    <div className="mx-auto w-[92%] max-w-[1440px] pb-16">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-[#173c2a]/10 py-5 sm:py-7">
        <div>
          <p className="font-display text-xl font-semibold tracking-tight">Lumina Green <span className="text-[#248252]">360</span></p>
          <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#79847e]">Shop administration</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <span className="hidden max-w-56 truncate text-xs text-[#79847e] xl:block" title={email}>{email}</span>
          <Link href="/products" target="_blank" rel="noopener noreferrer" className={secondaryButton}>View shop</Link>
          <form action={signOutAction} onSubmit={(event) => {
            if (dirty && !window.confirm("Discard your unsaved changes and sign out?")) event.preventDefault()
            else setDirty(false)
          }}>
            <SignOutButton disabled={busy} />
          </form>
        </div>
      </header>

      <div className="flex flex-wrap items-end justify-between gap-6 pb-7 pt-10 sm:pt-12">
        <div>
          <h1 className="font-display text-[clamp(2.2rem,4vw,3.5rem)] font-semibold leading-tight tracking-[-0.055em]">Your products.</h1>
          <p className="mt-2 text-sm leading-6 text-[#62716a]">A well-kept shop starts here. Add, update and organise your catalogue.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => setCategoryFormOpen((open) => !open)} disabled={busy} className={secondaryButton}>Add category</button>
          <button type="button" onClick={() => changeEditor("new")} disabled={busy || Boolean(loadError) || editor === "new"} className={`${primaryButtonClass} px-6 py-3 text-sm`}>Add product</button>
        </div>
      </div>

      {categoryFormOpen && (
        <section className="mb-7 rounded-2xl border border-[#173c2a]/10 bg-white p-4 sm:p-5">
          <h2 className="font-display text-lg font-semibold">{categoryEditing ? "Edit category" : "Add category"}</h2>
          <form
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              if (categoryBusy || !categoryName.trim()) return
              const data = new FormData()
              data.set("name", categoryName)
              if (categoryEditing) data.set("id", categoryEditing.id)
              setCategoryBusy(true)
              setMessage(undefined)
              startTransition(async () => {
                try {
                  const result = categoryEditing
                    ? await updateCategoryAction(data)
                    : await addCategoryAction({}, data)
                  if (result.error) setMessage({ kind: "error", text: result.error })
                  else {
                    setMessage({ kind: "success", text: result.success ?? "Category saved." })
                    setCategoryName("")
                    setCategoryEditing(null)
                    setCategoryFormOpen(false)
                    router.refresh()
                  }
                } catch {
                  setMessage({ kind: "error", text: "Couldn’t save the category. Check your connection and try again." })
                } finally {
                  setCategoryBusy(false)
                }
              })
            }}
          >
            <label className="min-w-60 flex-1">
              <span className="text-sm font-semibold">Category name</span>
              <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} required minLength={2} maxLength={60} placeholder="e.g. Office supplies" className={`${filterClass} mt-2 w-full`} />
            </label>
            <button type="submit" disabled={categoryBusy || categoryName.trim().length < 2} className={`${primaryButtonClass} px-5 py-3 text-sm`}>{categoryBusy ? "Saving…" : categoryEditing ? "Save category" : "Add category"}</button>
            <button type="button" onClick={() => { setCategoryFormOpen(false); setCategoryEditing(null); setCategoryName("") }} disabled={categoryBusy} className={secondaryButton}>Cancel</button>
          </form>

          <div className="mt-5 space-y-2">
            {categories.map((item) => (
              <div key={item.id || item.name} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#173c2a]/10 px-4 py-3">
                <span className="text-sm font-semibold">{item.name}</span>
                {item.id ? (
                  <div className="flex gap-2">
                    <button type="button" disabled={categoryBusy} onClick={() => { setCategoryEditing(item); setCategoryName(item.name); setCategoryFormOpen(true) }} className={secondaryButton}>Edit</button>
                    <button type="button" disabled={categoryBusy} onClick={() => setCategoryDeleteId(categoryDeleteId === item.id ? null : item.id)} className="rounded-full px-3 py-2 text-xs font-semibold text-[#9d443e] hover:bg-red-50">Delete</button>
                  </div>
                ) : (
                  <span className="text-xs text-[#79847e]">Run Supabase setup to enable editing</span>
                )}
                {categoryDeleteId === item.id && (
                  <div className="w-full rounded-xl border border-red-100 bg-red-50 px-4 py-3">
                    <p className="text-sm font-semibold text-red-900">Delete {item.name}?</p>
                    <p className="mt-1 text-xs leading-5 text-red-800">You cannot delete a category that is used by one or more products.</p>
                    <div className="mt-3 flex gap-2">
                      <button type="button" disabled={categoryBusy} onClick={() => {
                        const data = new FormData()
                        data.set("id", item.id)
                        setCategoryBusy(true)
                        setMessage(undefined)
                        startTransition(async () => {
                          try {
                            const result = await deleteCategoryAction(data)
                            if (result.error) setMessage({ kind: "error", text: result.error })
                            else {
                              setMessage({ kind: "success", text: result.success ?? "Category deleted." })
                              setCategoryDeleteId(null)
                              router.refresh()
                            }
                          } catch {
                            setMessage({ kind: "error", text: "Couldn’t delete the category. Check your connection and try again." })
                          } finally {
                            setCategoryBusy(false)
                          }
                        })
                      }} className="rounded-full bg-red-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{categoryBusy ? "Deleting…" : "Yes, delete"}</button>
                      <button type="button" disabled={categoryBusy} onClick={() => setCategoryDeleteId(null)} className={secondaryButton}>Cancel</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {!loadError && <dl className="mb-7 flex flex-wrap gap-x-7 gap-y-3 rounded-2xl border border-[#173c2a]/10 bg-white px-5 py-4 text-sm">
        <div className="flex items-baseline gap-2"><dt className="order-2 text-[#79847e]">Total products</dt><dd className="order-1 font-display text-xl font-semibold">{products.length}</dd></div>
        <div className="flex items-baseline gap-2"><dt className="order-2 text-[#79847e]">Published</dt><dd className="order-1 font-display text-xl font-semibold text-[#248252]">{publishedCount}</dd></div>
        <div className="flex items-baseline gap-2"><dt className="order-2 text-[#79847e]">Hidden</dt><dd className="order-1 font-display text-xl font-semibold">{products.length - publishedCount}</dd></div>
      </dl>}

      {message && <div role={message.kind === "error" ? "alert" : "status"} className={`mb-6 flex items-start justify-between gap-4 rounded-xl border px-4 py-3 text-sm leading-6 ${message.kind === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-[#bcdcc9] bg-[#eef7f1] text-[#205536]"}`}>
        <p>{message.text}</p>
        <button type="button" onClick={() => setMessage(undefined)} className="shrink-0 text-xs font-semibold underline underline-offset-4">Dismiss</button>
      </div>}

      {loadError ? (
        <section className="rounded-2xl border border-[#173c2a]/10 bg-white p-8">
          <h2 className="font-display text-xl font-semibold">Products are unavailable</h2>
          <p role="alert" className="mt-3 text-sm leading-7 text-[#62716a]">{loadError}</p>
          <button onClick={() => router.refresh()} className={`${secondaryButton} mt-5`}>Try again</button>
        </section>
      ) : (
        <div className={`grid items-start gap-6 ${editor ? "lg:grid-cols-[minmax(0,1fr)_minmax(350px,410px)]" : ""}`}>
          <section aria-labelledby="catalogue-list-heading" className={editor ? "order-2 min-w-0 lg:order-1" : "min-w-0"}>
            <h2 id="catalogue-list-heading" className="sr-only">Product catalogue</h2>
            <div className="mb-5 grid gap-3 sm:grid-cols-[minmax(140px,1fr)_auto_auto]">
              <label className="min-w-0"><span className="sr-only">Search products</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products…" className={`${filterClass} w-full`} /></label>
              <label><span className="sr-only">Filter by category</span><select value={category} onChange={(event) => setCategory(event.target.value)} className={`${filterClass} w-full`}><option value="All">All categories</option>{categories.map((item) => <option key={item.id || item.name} value={item.name}>{item.name}</option>)}</select></label>
              <label><span className="sr-only">Filter by visibility</span><select value={visibility} onChange={(event) => setVisibility(event.target.value)} className={`${filterClass} w-full`}><option value="All">All statuses</option><option>Published</option><option>Hidden</option></select></label>
            </div>
            <p className="mb-3 text-xs text-[#79847e]">{visibleProducts.length} {visibleProducts.length === 1 ? "product" : "products"}{visibleProducts.length !== products.length ? ` of ${products.length}` : ""} · ordered as shown in the shop</p>
            {visibleProducts.length === 0 ? <div className="rounded-2xl border border-dashed border-[#173c2a]/20 bg-white p-10 text-center">
              <h3 className="font-display text-xl font-semibold">{products.length ? "No matching products" : "Your first product goes here"}</h3>
              <p className="mt-2 text-sm leading-6 text-[#79847e]">{products.length ? "Try another search or clear the filters." : "Add a name, price and picture to start your catalogue."}</p>
              {products.length > 0 && <button type="button" onClick={() => { setQuery(""); setCategory("All"); setVisibility("All") }} className={`${secondaryButton} mt-5`}>Clear filters</button>}
            </div> : <div className="space-y-3">
              {visibleProducts.map((product) => <article key={product.id} aria-label={product.name} className={`overflow-hidden rounded-2xl border bg-white transition ${editor === product.id ? "border-[#248252] ring-1 ring-[#248252]/15" : "border-[#173c2a]/10"}`}>
                <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
                  <div className="relative size-20 shrink-0 overflow-hidden rounded-xl border border-[#173c2a]/5 bg-[#f8f9f8] sm:size-24">
                    <Image src={product.image_url} alt={product.image_alt} fill sizes="96px" className="object-contain p-2" />
                  </div>
                  <div className="min-w-0 flex-1 basis-36">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.09em]">
                      <span className="text-[#79847e]">{product.category}</span>
                      <span className={`rounded-full px-2 py-0.5 tracking-normal ${product.is_active ? "bg-[#eef7f1] text-[#247347]" : "bg-[#f0f1f2] text-[#748078]"}`}>{product.is_active ? "Published" : "Hidden"}</span>
                    </div>
                    <h3 className="break-words font-display text-lg font-semibold leading-tight tracking-tight">{product.name}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1"><p className="text-sm font-semibold">{formatPrice(product.price_kobo)}</p><p className="text-xs text-[#79847e]">Order {product.sort_order}</p></div>
                  </div>
                  <div className={`flex w-full flex-wrap gap-2 ${editor ? "xl:w-auto" : "sm:w-auto"}`}>
                    <button type="button" onClick={() => changeEditor(product.id)} disabled={busy || editor === product.id} className={secondaryButton} aria-label={`Edit ${product.name}`}>{editor === product.id ? "Editing" : "Edit"}</button>
                    <button type="button" onClick={() => toggleVisibility(product)} disabled={busy || editor === product.id} className={secondaryButton} aria-label={`${product.is_active ? "Hide" : "Publish"} ${product.name}`}>{pendingAction === product.id && deleteId !== product.id ? "Updating…" : product.is_active ? "Hide" : "Publish"}</button>
                    <button type="button" onClick={() => {
                      if (editor === product.id && !changeEditor(null)) return
                      setDeleteId(product.id)
                    }} disabled={busy} className="rounded-full px-3 py-2 text-xs font-semibold text-[#9d443e] hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 disabled:opacity-45" aria-label={`Delete ${product.name}`}>Delete</button>
                  </div>
                </div>
                {deleteId === product.id && <div role="region" aria-label={`Confirm deleting ${product.name}`} className="border-t border-red-100 bg-red-50 px-5 py-4">
                  <p className="text-sm font-semibold text-red-900">Delete {product.name}?</p>
                  <p className="mt-1 text-xs leading-5 text-red-800">This removes the product from your catalogue and shop. You can hide it instead if you may need it later.</p>
                  <div className="mt-3 flex flex-wrap gap-3"><button type="button" disabled={busy} onClick={() => deleteProduct(product)} className="rounded-full bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50">{pendingAction === product.id ? "Deleting…" : "Yes, delete product"}</button><button type="button" disabled={busy} onClick={() => setDeleteId(null)} className={secondaryButton}>Keep product</button></div>
                </div>}
              </article>)}
            </div>}
          </section>

          {editor && <div className="order-1 min-w-0 lg:order-2">
            <ProductEditor key={editor} product={editingProduct} categories={categories} nextOrder={nextOrder} onCancel={() => changeEditor(null)} onDirty={() => setDirty(true)} onSavingChange={setEditorBusy} onSaved={(text) => {
              setEditor(null)
              setDirty(false)
              setMessage({ kind: "success", text })
              router.refresh()
            }} />
          </div>}
        </div>
      )}
      <p className="mt-10 border-t border-[#173c2a]/10 pt-5 text-xs leading-5 text-[#79847e]">Changes are saved to your catalogue. Customers see published updates when they refresh the shop.</p>
    </div>
  )
}
