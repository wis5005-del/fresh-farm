'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import type { Product, TaxType } from '@/types'
import { isScheduledFuture, publishLabel, todayKST } from '@/lib/kst'
import { addDays, digits, isMissingTable, shortDate, toInt, won } from '@/lib/admin-ui'
import { AdminShell, useAdminToast } from '@/components/admin/AdminShell'
import { Sheet } from '@/components/admin/Sheet'
import { CostTaxFields } from '@/components/admin/CostFields'
import { ProductImage } from '@/components/ProductImage'
import { BackIcon, CalendarIcon, ChevronRightIcon, ImageIcon, PlusIcon } from '@/components/Icons'
import {
  PUBLISH_NOW,
  PublishControl,
  publishFromISO,
  publishInvalid,
  publishToISO,
  type PublishValue,
} from '@/components/PublishControl'

type Draft = {
  id?: string
  name: string
  description: string
  price: string
  stock: string
  cost: string
  tax: TaxType
  // 수정 전 값(바뀌었는지 비교용)
  origCost: string
  origTax: TaxType
  applyPast: boolean
  image_url: string
  sale_date: string
  is_active: boolean
  publish: PublishValue
  saveTemplate: boolean
}

export default function ProductsPage() {
  return (
    <AdminShell
      title="판매 상품"
      backHref="/admin"
      right={
        <a href="/admin/library" className="btn btn-secondary !h-10 !px-3.5 text-caption">
          <PlusIcon className="w-4 h-4" /> 상품 올리기
        </a>
      }
    >
      <Products />
    </AdminShell>
  )
}

function Products() {
  const showToast = useAdminToast()
  const [today, setToday] = useState('')
  const [date, setDate] = useState('')
  const [all, setAll] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [loadedKey, setLoadedKey] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [templateNames, setTemplateNames] = useState<Set<string>>(new Set())
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // 오늘 날짜·URL 값은 브라우저에서만 알 수 있어서 마운트 후에 초기화합니다 (프리렌더와 일치)
    const t = todayKST()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(t)
    const q = new URLSearchParams(window.location.search).get('date')
    setDate(q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : t)
  }, [])

  const load = useCallback(async () => {
    const supabase = createClient()
    let query = supabase.from('products').select('*')
    if (!all) query = query.eq('sale_date', date)
    const { data, error } = await query
      .order('sale_date', { ascending: false })
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true })
    if (error) showToast('상품을 불러오지 못했어요', 'error')
    setProducts((data || []) as Product[])
    const t = await supabase.from('product_templates').select('name')
    setTemplateNames(new Set(((t.data || []) as { name: string }[]).map((x) => x.name.trim())))
    setLoadedKey(`${all ? 'all' : date}`)
  }, [date, all, showToast])

  useEffect(() => {
    if (!date) return
    let alive = true
    Promise.resolve().then(() => {
      if (alive) load()
    })
    return () => {
      alive = false
    }
  }, [date, load])

  const loading = loadedKey !== (all ? 'all' : date)

  const scheduledCount = useMemo(() => products.filter((p) => isScheduledFuture(p.publish_at)).length, [products])

  function openNew() {
    setDraft({
      name: '',
      description: '',
      price: '',
      stock: '',
      cost: '',
      tax: 'taxable',
      origCost: '',
      origTax: 'taxable',
      applyPast: false,
      image_url: '',
      sale_date: all ? today : date,
      is_active: true,
      publish: PUBLISH_NOW,
      saveTemplate: false,
    })
  }

  function openEdit(p: Product) {
    setDraft({
      id: p.id,
      name: p.name,
      description: p.description || '',
      price: String(p.price),
      stock: String(p.stock),
      cost: p.cost_price != null ? String(p.cost_price) : '',
      tax: p.tax_type === 'exempt' ? 'exempt' : 'taxable',
      origCost: p.cost_price != null ? String(p.cost_price) : '',
      origTax: p.tax_type === 'exempt' ? 'exempt' : 'taxable',
      // 매입가를 처음 입력하는 경우엔 지난 주문에도 채우는 게 기본
      applyPast: p.cost_price == null,
      image_url: p.image_url || '',
      sale_date: p.sale_date || today,
      is_active: p.is_active,
      publish: publishFromISO(p.publish_at),
      saveTemplate: false,
    })
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !draft) return
    if (file.size > 10 * 1024 * 1024) {
      showToast('10MB 이하 사진만 올릴 수 있어요', 'error')
      return
    }
    setUploading(true)
    const supabase = createClient()
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
    const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    const { error } = await supabase.storage.from('product-images').upload(path, file, { contentType: file.type || undefined })
    setUploading(false)
    if (error) {
      showToast('사진을 올리지 못했어요', 'error')
      return
    }
    const url = supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl
    setDraft((d) => (d ? { ...d, image_url: url } : d))
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!draft || busy) return
    const publishAt = publishToISO(draft.publish)
    if (publishAt === undefined) {
      showToast('공개할 날짜와 시간을 입력해 주세요', 'error')
      return
    }
    const price = toInt(draft.price)
    const stock = toInt(draft.stock)
    if (!draft.name.trim() || Number.isNaN(price) || Number.isNaN(stock)) return
    setBusy(true)
    const supabase = createClient()
    const row = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      price,
      stock,
      cost_price: draft.cost === '' ? null : Number(draft.cost),
      tax_type: draft.tax,
      image_url: draft.image_url || null,
      sale_date: draft.sale_date,
      is_active: draft.is_active,
      publish_at: publishAt,
    }
    const { error } = draft.id
      ? await supabase.from('products').update(row).eq('id', draft.id)
      : await supabase.from('products').insert(row)
    if (error) {
      setBusy(false)
      showToast('저장하지 못했어요. 다시 시도해 주세요', 'error')
      return
    }
    let note = draft.id ? '수정했어요' : '등록했어요'
    // 이미 받은 주문에도 반영 (선택). 매입가를 처음 넣는 경우엔 비어 있던 항목만 채워서 기존 스냅샷을 지키지 않아도 되는 부분만 건드립니다.
    if (draft.id && (draft.cost !== draft.origCost || draft.tax !== draft.origTax) && draft.applyPast) {
      const r = await supabase.rpc('apply_product_cost_to_orders', {
        p_product_id: draft.id,
        p_cost_price: row.cost_price,
        p_tax_type: row.tax_type,
        p_only_missing: draft.origCost === '' && draft.origTax === draft.tax,
      })
      note = r.error ? `${note} (지난 주문 반영은 실패했어요)` : r.data > 0 ? `${note} · 지난 주문 ${r.data}건에도 반영` : note
    }
    if (draft.saveTemplate && !templateNames.has(row.name)) {
      const t = await supabase.from('product_templates').insert({
        name: row.name,
        description: row.description,
        image_url: row.image_url,
        default_price: price,
        default_stock: stock,
        cost_price: row.cost_price,
        tax_type: row.tax_type,
      })
      note = t.error ? `${note} (라이브러리 저장은 실패했어요)` : `${note} · 라이브러리에도 저장했어요`
    }
    setBusy(false)
    setDraft(null)
    await load()
    showToast(note)
  }

  async function toggleActive(p: Product) {
    const next = !p.is_active
    setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, is_active: next } : x)))
    const { error } = await createClient().from('products').update({ is_active: next }).eq('id', p.id)
    if (error) {
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, is_active: p.is_active } : x)))
      showToast('바꾸지 못했어요', 'error')
    }
  }

  async function saveAsTemplate() {
    if (!draft?.id || busy) return
    setBusy(true)
    const { error } = await createClient()
      .from('product_templates')
      .insert({
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        image_url: draft.image_url || null,
        default_price: toInt(draft.price) || 0,
        default_stock: toInt(draft.stock) || 0,
        cost_price: draft.cost === '' ? null : Number(draft.cost),
        tax_type: draft.tax,
      })
    setBusy(false)
    if (error) {
      showToast(isMissingTable(error) ? '라이브러리 테이블이 아직 없어요' : '저장하지 못했어요', 'error')
      return
    }
    setTemplateNames((s) => new Set(s).add(draft.name.trim()))
    showToast('라이브러리에 저장했어요')
  }

  async function remove() {
    if (!draft?.id || busy) return
    if (!confirm(`'${draft.name}'을(를) 삭제할까요?`)) return
    setBusy(true)
    const { error } = await createClient().from('products').delete().eq('id', draft.id)
    setBusy(false)
    if (error) {
      showToast(error.code === '23503' ? '주문이 있는 상품은 지울 수 없어요. 숨김으로 바꿔 주세요' : '삭제하지 못했어요', 'error')
      return
    }
    setDraft(null)
    await load()
    showToast('삭제했어요')
  }

  const costChanged = !!draft && draft.id !== undefined && (draft.cost !== draft.origCost || draft.tax !== draft.origTax)

  const invalid =
    !draft ||
    !draft.name.trim() ||
    Number.isNaN(toInt(draft.price)) ||
    Number.isNaN(toInt(draft.stock)) ||
    publishInvalid(draft.publish)

  return (
    <main className="container-narrow pt-4 pb-16">
      {/* 날짜 */}
      <div className="flex items-center gap-1">
        {!all && (
          <button type="button" className="icon-btn" aria-label="전날" onClick={() => setDate(addDays(date, -1))}>
            <BackIcon className="w-5 h-5" />
          </button>
        )}
        <label className="relative flex-1 min-w-0 h-11 flex items-center justify-center gap-2 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line-soft)] cursor-pointer">
          <CalendarIcon className="w-4 h-4 text-text-3" />
          <span className="text-body font-semibold text-text">{all ? '전체 날짜' : shortDate(date)}</span>
          {!all && date === today && <span className="text-caption font-semibold text-accent">오늘</span>}
          <input
            type="date"
            value={date}
            onChange={(e) => {
              if (e.target.value) {
                setAll(false)
                setDate(e.target.value)
              }
            }}
            className="absolute inset-0 opacity-0 cursor-pointer"
            aria-label="날짜 선택"
          />
        </label>
        {!all && (
          <button type="button" className="icon-btn" aria-label="다음날" onClick={() => setDate(addDays(date, 1))}>
            <ChevronRightIcon className="w-5 h-5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          aria-pressed={all}
          className={`h-11 px-3.5 rounded-xl text-caption font-semibold ${all ? 'bg-dark text-white' : 'bg-surface text-text-2 shadow-[inset_0_0_0_1px_var(--line)]'}`}
        >
          전체
        </button>
      </div>

      <div className="mt-3 px-1 flex items-center justify-between min-h-9">
        <p className="text-caption text-text-3 num">
          {!loading && products.length > 0 ? `${products.length}개${scheduledCount > 0 ? ` · 예약 ${scheduledCount}개` : ''}` : ''}
        </p>
        <button type="button" onClick={openNew} className="h-9 px-2 -mr-2 text-caption font-semibold text-accent">
          + 직접 추가
        </button>
      </div>

      {loading ? (
        <div className="mt-4 space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-[76px] rounded-2xl" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="mt-16 text-center">
          <p className="text-headline font-semibold text-text">{all ? '상품이 없어요' : `${shortDate(date)} 상품이 없어요`}</p>
          <a href="/admin/library" className="btn btn-primary !w-auto px-6 mt-5 mx-auto">
            상품 올리기
          </a>
        </div>
      ) : (
        <ul className="mt-2 space-y-2">
          {products.map((p) => {
            const scheduled = isScheduledFuture(p.publish_at)
            return (
              <li key={p.id} className="card flex items-center gap-1 pr-3">
                <button type="button" onClick={() => openEdit(p)} className="flex items-center gap-3 flex-1 min-w-0 p-3 text-left" aria-label={`${p.name} 수정`}>
                  <ProductImage src={p.image_url} alt={p.name} dim={!p.is_active} className="w-14 h-14 rounded-xl shrink-0" iconClassName="w-5 h-5" />
                  <span className="min-w-0">
                    <span className={`block text-body font-semibold truncate ${p.is_active ? 'text-text' : 'text-text-3'}`}>{p.name}</span>
                    <span className="block text-caption text-text-3 num truncate">
                      {won(p.price)} · 재고 {p.stock}
                      {p.tax_type === 'exempt' ? ' · 면세' : ''}
                      {all && p.sale_date ? ` · ${p.sale_date.slice(5).replace('-', '/')}` : ''}
                    </span>
                    {(scheduled || p.stock <= 0 || !p.is_active || p.cost_price == null) && (
                      <span className="mt-1 flex gap-1.5">
                        {!p.is_active && <span className="h-5 px-2 rounded-full bg-fill text-text-3 text-micro leading-5 font-semibold">숨김</span>}
                        {scheduled && p.publish_at && (
                          <span className="h-5 px-2 rounded-full bg-amber-100 text-amber-700 text-micro leading-5 font-semibold">
                            예약 {publishLabel(p.publish_at, p.sale_date)}
                          </span>
                        )}
                        {p.stock <= 0 && <span className="h-5 px-2 rounded-full bg-fill text-text-2 text-micro leading-5 font-semibold">품절</span>}
                        {p.cost_price == null && <span className="h-5 px-2 rounded-full bg-amber-100 text-amber-700 text-micro leading-5 font-semibold">매입가 없음</span>}
                      </span>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={p.is_active}
                  aria-label={`${p.name} ${p.is_active ? '판매중' : '숨김'}`}
                  onClick={() => toggleActive(p)}
                  className="shrink-0 grid place-items-center w-12 h-12"
                >
                  <span className={`relative w-11 h-6 rounded-full transition-colors ${p.is_active ? 'bg-accent' : 'bg-fill-strong'}`}>
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${p.is_active ? 'translate-x-5' : ''}`} />
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {draft && (
        <Sheet
          title={draft.id ? '상품 수정' : '새 상품'}
          onClose={() => !busy && setDraft(null)}
          footer={
            <button type="submit" form="product-form" className="btn btn-primary" disabled={busy || uploading || invalid}>
              {busy ? '저장 중…' : draft.id ? '저장' : '등록'}
            </button>
          }
        >
          <form id="product-form" onSubmit={save} className="space-y-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-20 h-20 rounded-2xl overflow-hidden bg-fill grid place-items-center text-text-3 shrink-0 shadow-[inset_0_0_0_1px_var(--line-soft)]"
                aria-label="사진 선택"
              >
                {draft.image_url ? <img src={draft.image_url} alt="" className="w-full h-full object-cover" /> : <ImageIcon className="w-7 h-7" strokeWidth={1.5} />}
              </button>
              <div className="text-caption">
                <button type="button" onClick={() => fileRef.current?.click()} className="font-semibold text-accent">
                  {uploading ? '올리는 중…' : draft.image_url ? '사진 바꾸기' : '사진 올리기'}
                </button>
                {draft.image_url && !uploading && (
                  <button type="button" onClick={() => setDraft({ ...draft, image_url: '' })} className="ml-3 font-semibold text-text-3">
                    삭제
                  </button>
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={upload} />
            </div>

            <div>
              <label className="field-label" htmlFor="p-name">
                상품명
              </label>
              <input id="p-name" className="field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label" htmlFor="p-price">
                  가격(원)
                </label>
                <input id="p-price" className="field num" inputMode="numeric" value={draft.price} onChange={(e) => setDraft({ ...draft, price: digits(e.target.value) })} required />
              </div>
              <div>
                <label className="field-label" htmlFor="p-stock">
                  재고(개)
                </label>
                <input id="p-stock" className="field num" inputMode="numeric" value={draft.stock} onChange={(e) => setDraft({ ...draft, stock: digits(e.target.value) })} required />
              </div>
            </div>

            <CostTaxFields
              idPrefix="p"
              cost={draft.cost}
              tax={draft.tax}
              onCost={(v) => setDraft({ ...draft, cost: v })}
              onTax={(v) => setDraft({ ...draft, tax: v })}
            />
            {costChanged && (
              <label className="flex items-center justify-between gap-3 -mt-1 px-1 min-h-11 text-caption font-medium text-text-2">
                <span>
                  이미 받은 주문에도 반영
                  <span className="block text-micro font-normal text-text-3">끄면 지난 주문의 이익은 그대로 유지돼요</span>
                </span>
                <input type="checkbox" className="w-6 h-6 accent-[#1F5C3F] shrink-0" checked={draft.applyPast} onChange={(e) => setDraft({ ...draft, applyPast: e.target.checked })} />
              </label>
            )}

            <div className="rounded-2xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line-soft)]">
              <PublishControl value={draft.publish} onChange={(v) => setDraft({ ...draft, publish: v })} saleDate={draft.sale_date} label="공개 시간" />
            </div>

            <div>
              <label className="field-label" htmlFor="p-date">
                판매일
              </label>
              <input id="p-date" type="date" className="field num" value={draft.sale_date} onChange={(e) => e.target.value && setDraft({ ...draft, sale_date: e.target.value })} required />
            </div>

            <label className="flex items-center justify-between h-12 px-1 text-body font-medium text-text">
              고객 화면에 보이기
              <input type="checkbox" className="w-6 h-6 accent-[#1F5C3F]" checked={draft.is_active} onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })} />
            </label>

            {!draft.id && (
              <label className="flex items-center justify-between h-12 px-1 text-body font-medium text-text">
                라이브러리에도 저장
                <input type="checkbox" className="w-6 h-6 accent-[#1F5C3F]" checked={draft.saveTemplate} onChange={(e) => setDraft({ ...draft, saveTemplate: e.target.checked })} />
              </label>
            )}

            {draft.id && (
              <details className="group border-t border-line-soft pt-3">
                <summary className="h-11 flex items-center justify-between cursor-pointer list-none text-body font-semibold text-text-2">
                  더보기
                  <ChevronRightIcon className="w-5 h-5 text-text-4 transition-transform group-open:rotate-90" />
                </summary>
                <div className="mt-1 space-y-1">
                  <button type="button" onClick={saveAsTemplate} disabled={busy || templateNames.has(draft.name.trim())} className="w-full h-12 text-left px-1 text-body font-medium text-text disabled:text-text-4">
                    {templateNames.has(draft.name.trim()) ? '라이브러리에 있음' : '라이브러리에 저장'}
                  </button>
                  <button type="button" onClick={remove} disabled={busy} className="w-full h-12 text-left px-1 text-body font-medium text-danger">
                    상품 삭제
                  </button>
                </div>
              </details>
            )}
          </form>
        </Sheet>
      )}
    </main>
  )
}
