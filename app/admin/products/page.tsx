'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminApi, uploadAdminImage } from '@/lib/admin-client'
import type { Product, TaxType } from '@/types'
import { isScheduledFuture, publishLabel, todayKST } from '@/lib/kst'
import { addDays, digits, shortDate, toInt, won } from '@/lib/admin-ui'
import { AdminShell, useAdminToast } from '@/components/admin/AdminShell'
import { Sheet } from '@/components/admin/Sheet'
import { CostTaxFields } from '@/components/admin/CostFields'
import { AliasField } from '@/components/admin/AliasField'
import { BarcodeField } from '@/components/admin/BarcodeField'
import { DetailFields, detailsFrom, detailsPayload, emptyDetails, type DetailDraft } from '@/components/admin/DetailFields'
import { ProductImage } from '@/components/ProductImage'
import { BackIcon, CalendarIcon, CheckIcon, ChevronRightIcon, ImageIcon, PlusIcon } from '@/components/Icons'
import { dayOfMonth, mdSlash, mdSlashW, pickupRange, weekdayShort } from '@/lib/pickup'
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
  /** 수정 중인 상품의 원래 판매일 (새 상품은 '') */
  sale_date: string
  /** 판매(픽업) 날짜 — 여러 날 고르면 날짜마다 상품 행을 하나씩 만들어요 */
  dates: string[]
  /** 날짜별 수량 (비우면 기본 수량) */
  qty: Record<string, string>
  is_active: boolean
  publish: PublishValue
  saveTemplate: boolean
  aliases: string[]
  today_only: boolean
  barcode: string
  details: DetailDraft
  category: string
  original_price: string
  unit_grams: string
  servings: string
}

/** 바코드 입력값 정리: 제어문자·앞뒤 공백 제거 */
function cleanBarcode(v: string) {
  return v.replace(/[\u0000-\u001F\u007F]/g, '').trim()
}
const BARCODE_RE = /^[0-9A-Za-z._-]{1,64}$/

/** 저장 실패 메시지 (서버 오류 코드 → 한국어) */
function saveErrorText(error: string) {
  if (error.startsWith('barcode_conflict')) {
    const name = error.split(':').slice(1).join(':').trim()
    return `같은 판매일에 같은 바코드 상품이 있어요${name ? ` (${name})` : ''}`
  }
  if (error.startsWith('barcode must')) return '바코드는 영문·숫자로만 입력해 주세요'
  return '저장하지 못했어요. 다시 시도해 주세요'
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
    const r = await adminApi<{ products: Product[]; templates: { name: string }[] }>(
      all ? '/api/admin/products?all=1' : `/api/admin/products?date=${date}`
    )
    if (!r.ok) showToast('상품을 불러오지 못했어요', 'error')
    setProducts(r.ok ? r.data.products : [])
    setTemplateNames(new Set((r.ok ? r.data.templates : []).map((x) => x.name.trim())))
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
      sale_date: '',
      dates: [!all && pickupRange(today || todayKST()).includes(date) ? date : today || todayKST()],
      qty: {},
      is_active: true,
      publish: PUBLISH_NOW,
      saveTemplate: false,
      aliases: [],
      today_only: false,
      category: '기타',
      original_price: '',
      unit_grams: '',
      servings: '',
      barcode: '',
      details: emptyDetails(),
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
      dates: [p.sale_date || today],
      qty: {},
      is_active: p.is_active,
      publish: publishFromISO(p.publish_at),
      saveTemplate: false,
      aliases: p.aliases ?? [],
      today_only: !!p.today_only,
      category: p.category || '기타',
      original_price: p.original_price != null ? String(p.original_price) : '',
      unit_grams: p.unit_grams != null ? String(p.unit_grams) : '',
      servings: p.servings != null ? String(p.servings) : '',
      barcode: p.barcode ?? '',
      details: detailsFrom(p),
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
    const url = await uploadAdminImage(file, 'products')
    setUploading(false)
    if (!url) {
      showToast('사진을 올리지 못했어요', 'error')
      return
    }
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
    if (!draft.name.trim() || Number.isNaN(price) || Number.isNaN(stock) || draft.dates.length === 0) return
    const barcode = cleanBarcode(draft.barcode)
    if (barcode && !BARCODE_RE.test(barcode)) {
      showToast('바코드는 영문·숫자로만 입력해 주세요', 'error')
      return
    }
    const dates = [...draft.dates].sort()
    const qtyOf = (d: string) => (draft.qty[d] !== undefined && draft.qty[d] !== '' ? toInt(draft.qty[d]) : stock)
    // 수정: 원래 날짜를 고른 채면 그 행을 그대로 고치고, 빼면 그 행을 첫 날짜로 옮겨요. 나머지 날짜는 새 행으로 만들어요
    const mainDate = draft.id ? (dates.includes(draft.sale_date) ? draft.sale_date : dates[0]) : dates[0]
    const extraDates = draft.id ? dates.filter((d) => d !== mainDate) : dates
    setBusy(true)
    const row = {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      price,
      stock,
      cost_price: draft.cost === '' ? null : Number(draft.cost),
      tax_type: draft.tax,
      image_url: draft.image_url || null,
      sale_date: mainDate,
      is_active: draft.is_active,
      publish_at: publishAt,
      aliases: draft.aliases,
      today_only: draft.today_only,
      barcode: barcode || null,
      category: draft.category || '기타',
      original_price: draft.original_price === '' ? null : Number(draft.original_price),
      unit_grams: draft.unit_grams === '' ? null : Number(draft.unit_grams),
      servings: draft.servings === '' ? null : Number(draft.servings),
      ...detailsPayload(draft.details),
    }
    const changed = draft.id !== undefined && (draft.cost !== draft.origCost || draft.tax !== draft.origTax)
    // 이미 받은 주문에도 반영: 매입가를 처음 넣는 경우엔 비어 있던 항목만 채우고, 아니면 덮어씁니다
    const applyMode = changed && draft.applyPast ? (draft.origCost === '' && draft.origTax === draft.tax ? 'missing' : 'all') : undefined
    const res = draft.id
      ? await adminApi<{ applied_order_items?: number; apply_error?: string }>(`/api/admin/products/${draft.id}`, {
          method: 'PATCH',
          body: { ...row, stock: qtyOf(mainDate), ...(applyMode ? { apply_to_orders: applyMode } : {}) },
        })
      : await adminApi('/api/admin/products', {
          method: 'POST',
          // 날짜마다 상품 행을 하나씩 (전부 성공하거나 전부 실패)
          body: { items: extraDates.map((d) => ({ ...row, sale_date: d, stock: qtyOf(d) })), atomic: true },
        })
    if (!res.ok) {
      setBusy(false)
      showToast(saveErrorText(res.error), 'error')
      return
    }
    let extraFailed = false
    if (draft.id && extraDates.length > 0) {
      const more = await adminApi('/api/admin/products', {
        method: 'POST',
        body: { items: extraDates.map((d) => ({ ...row, sale_date: d, stock: qtyOf(d) })), atomic: true },
      })
      extraFailed = !more.ok
    }
    let note = draft.id
      ? extraDates.length > 0
        ? extraFailed
          ? '수정했어요 (다른 날짜 추가는 실패했어요)'
          : `수정했어요 · ${extraDates.map(mdSlash).join(', ')}에도 올렸어요`
        : '수정했어요'
      : dates.length > 1
        ? `${dates.length}개 날짜에 등록했어요`
        : '등록했어요'
    if (applyMode) {
      const d = res.data as { applied_order_items?: number; apply_error?: string }
      note = d.apply_error ? `${note} (지난 주문 반영은 실패했어요)` : d.applied_order_items ? `${note} · 지난 주문 ${d.applied_order_items}건에도 반영` : note
    }
    if (draft.saveTemplate && !templateNames.has(row.name)) {
      const t = await adminApi('/api/admin/templates', {
        method: 'POST',
        body: {
          name: row.name,
          description: row.description,
          image_url: row.image_url,
          default_price: price,
          default_stock: stock,
          cost_price: row.cost_price,
          tax_type: row.tax_type,
          aliases: row.aliases,
          barcode: row.barcode,
          ...detailsPayload(draft.details),
        },
      })
      note = !t.ok ? `${note} (라이브러리 저장은 실패했어요)` : `${note} · 라이브러리에도 저장했어요`
    }
    setBusy(false)
    setDraft(null)
    await load()
    showToast(note)
  }

  async function toggleActive(p: Product) {
    const next = !p.is_active
    setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, is_active: next } : x)))
    const r = await adminApi(`/api/admin/products/${p.id}`, { method: 'PATCH', body: { is_active: next } })
    if (!r.ok) {
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, is_active: p.is_active } : x)))
      showToast('바꾸지 못했어요', 'error')
    }
  }

  async function saveAsTemplate() {
    if (!draft?.id || busy) return
    setBusy(true)
    const r = await adminApi('/api/admin/templates', {
      method: 'POST',
      body: {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        image_url: draft.image_url || null,
        default_price: toInt(draft.price) || 0,
        default_stock: toInt(draft.stock) || 0,
        cost_price: draft.cost === '' ? null : Number(draft.cost),
        tax_type: draft.tax,
        aliases: draft.aliases,
        barcode: cleanBarcode(draft.barcode) || null,
        ...detailsPayload(draft.details),
      },
    })
    setBusy(false)
    if (!r.ok) {
      showToast('저장하지 못했어요', 'error')
      return
    }
    setTemplateNames((s) => new Set(s).add(draft.name.trim()))
    showToast('라이브러리에 저장했어요')
  }

  async function remove() {
    if (!draft?.id || busy) return
    if (!confirm(`'${draft.name}'을(를) 삭제할까요?`)) return
    setBusy(true)
    const r = await adminApi(`/api/admin/products/${draft.id}`, { method: 'DELETE' })
    setBusy(false)
    if (!r.ok) {
      showToast(r.status === 409 ? '주문이 있는 상품은 지울 수 없어요. 숨김으로 바꿔 주세요' : '삭제하지 못했어요', 'error')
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
    draft.dates.length === 0 ||
    draft.dates.some((d) => draft.qty[d] !== undefined && draft.qty[d] !== '' && Number.isNaN(toInt(draft.qty[d]))) ||
    publishInvalid(draft.publish) ||
    (draft.original_price !== '' && Number(draft.original_price) <= toInt(draft.price))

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
        <button type="button" onClick={openNew} className="h-11 px-3 -mr-3 text-caption font-semibold text-accent">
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
              <div className="text-caption flex items-center">
                <button type="button" onClick={() => fileRef.current?.click()} className="min-h-11 px-1 font-semibold text-accent">
                  {uploading ? '올리는 중…' : draft.image_url ? '사진 바꾸기' : '사진 올리기'}
                </button>
                {draft.image_url && !uploading && (
                  <button type="button" onClick={() => setDraft({ ...draft, image_url: '' })} className="ml-2 min-h-11 min-w-11 px-1 font-semibold text-text-3">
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
            <AliasField id="p-alias" value={draft.aliases} onChange={(v) => setDraft({ ...draft, aliases: v })} />
            <BarcodeField id="p-barcode" value={draft.barcode} onChange={(v) => setDraft({ ...draft, barcode: v })} />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label" htmlFor="p-price">
                  판매가(원)
                </label>
                <input id="p-price" className="field num" inputMode="numeric" value={draft.price} onChange={(e) => setDraft({ ...draft, price: digits(e.target.value) })} required />
              </div>
              <div>
                <label className="field-label" htmlFor="p-stock">
                  기본 수량(개)
                </label>
                <input id="p-stock" className="field num" inputMode="numeric" value={draft.stock} onChange={(e) => setDraft({ ...draft, stock: digits(e.target.value) })} required />
              </div>
            </div>

            <DisplayFields draft={draft} onChange={(patch) => setDraft({ ...draft, ...patch })} />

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
              <PublishControl value={draft.publish} onChange={(v) => setDraft({ ...draft, publish: v })} saleDate={[...draft.dates].sort()[0] || draft.sale_date || today} label="공개 시간" />
            </div>

            <SaleDatePicker draft={draft} today={today} onChange={(patch) => setDraft({ ...draft, ...patch })} />

            <DetailFields key={draft.id || 'new'} idPrefix="p" value={draft.details} onChange={(v) => setDraft({ ...draft, details: v })} />

            <label className="flex items-center justify-between h-12 px-1 text-body font-medium text-text">
              <span>
                &lsquo;오늘만&rsquo; 배지 <span className="font-normal text-text-4">손님 화면 카드에 표시</span>
              </span>
              <input type="checkbox" className="w-6 h-6 accent-[#1F5C3F]" checked={draft.today_only} onChange={(e) => setDraft({ ...draft, today_only: e.target.checked })} />
            </label>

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

/** 판매(픽업) 날짜: 오늘~4일 뒤 칩 복수 선택 + 날짜별 수량 */
function SaleDatePicker({ draft, today, onChange }: { draft: Draft; today: string; onChange: (patch: Partial<Draft>) => void }) {
  const range = pickupRange(today || todayKST())
  // 범위 밖(지난 날 등) 상품을 고칠 때는 원래 날짜 칩도 앞에 보여줘요
  const options = draft.id && draft.sale_date && !range.includes(draft.sale_date) ? [draft.sale_date, ...range] : range
  const selected = [...draft.dates].sort()

  function toggle(d: string) {
    const on = draft.dates.includes(d)
    const dates = on ? draft.dates.filter((x) => x !== d) : [...draft.dates, d]
    onChange({ dates })
  }

  return (
    <div className="rounded-2xl bg-surface p-4 shadow-[inset_0_0_0_1px_var(--line-soft)]">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-body font-semibold text-text">판매(픽업) 날짜</p>
        <span className={`text-caption font-semibold num ${selected.length ? 'text-accent' : 'text-danger'}`}>
          {selected.length ? `${selected.length}일 선택` : '날짜를 골라 주세요'}
        </span>
      </div>
      <p className="mt-0.5 text-micro text-text-3">오늘부터 4일 뒤까지 고를 수 있어요 · 여러 날 선택 가능</p>

      <div className={`mt-3 grid gap-2 ${options.length > 5 ? 'grid-cols-6' : 'grid-cols-5'}`} role="group" aria-label="판매 날짜">
        {options.map((d) => {
          const on = draft.dates.includes(d)
          const outside = !range.includes(d)
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={`${d === today ? '오늘 ' : ''}${mdSlashW(d)}`}
              onClick={() => toggle(d)}
              className={`h-[84px] rounded-[6px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                on ? 'bg-accent-soft text-accent shadow-[inset_0_0_0_1.5px_var(--accent)]' : 'bg-surface text-text shadow-[inset_0_0_0_1px_var(--line)]'
              }`}
            >
              <span className={`text-micro font-semibold ${on ? 'text-accent' : 'text-text-3'}`}>{d === today ? '오늘' : outside ? mdSlash(d).split('/')[0] + '월' : weekdayShort(d)}</span>
              <span className="text-[1.25rem] leading-6 font-bold num">{dayOfMonth(d)}</span>
              <span
                className={`mt-0.5 w-[18px] h-[18px] rounded-full grid place-items-center ${on ? 'bg-accent text-white' : 'shadow-[inset_0_0_0_1.5px_var(--line)]'}`}
                aria-hidden="true"
              >
                {on && <CheckIcon className="w-3 h-3" strokeWidth={2.6} />}
              </span>
            </button>
          )
        })}
      </div>

      {selected.length > 0 && (
        <div className="mt-3 rounded-[6px] bg-bg px-3.5 py-3">
          <p className="text-micro leading-[18px] text-text-2 break-keep">
            {draft.id
              ? '이 상품은 그대로 두고, 새로 고른 날짜에 같은 상품을 하나씩 더 만들어요. 손님은 홈의 날짜 탭에서 그날 상품을 봐요.'
              : '선택한 날짜마다 상품이 하나씩 만들어져요. 손님은 홈의 날짜 탭에서 그날 상품을 봐요.'}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {selected.map((d) => (
              <span key={d} className="h-6 px-2 rounded-full bg-surface text-micro leading-6 font-semibold text-accent shadow-[inset_0_0_0_1px_var(--line)] num">
                {mdSlashW(d)}
                {d === today ? ' · 오늘' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {selected.length > 0 && (
        <div className="mt-4">
          <div className="flex items-baseline justify-between">
            <p className="text-caption font-semibold text-text-2">날짜별 수량</p>
            <p className="text-micro text-text-3">비우면 기본 수량{draft.stock ? ` ${draft.stock}개` : ''}</p>
          </div>
          <div className="mt-2 space-y-2">
            {selected.map((d) => (
              <label key={d} className="flex items-center gap-3">
                <span className="w-24 flex-none text-body font-semibold text-text num">
                  {mdSlash(d)} <span className="text-micro font-medium text-text-3">{weekdayShort(d)}</span>
                </span>
                <span className="relative flex-1">
                  <input
                    className="field num pr-10"
                    inputMode="numeric"
                    aria-label={`${mdSlashW(d)} 수량`}
                    placeholder={draft.stock || '0'}
                    value={draft.qty[d] ?? ''}
                    onChange={(e) => onChange({ qty: { ...draft.qty, [d]: digits(e.target.value) } })}
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-caption text-text-3 pointer-events-none">개</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

const CATS = ['과일', '채소', '반찬', '밀키트', '기타']

/** v4a 손님 화면 표시: 카테고리, 정가(할인 표시), 단가 기준 */
function DisplayFields({ draft, onChange }: { draft: Draft; onChange: (patch: Partial<Draft>) => void }) {
  const price = Number(draft.price || 0)
  const orig = draft.original_price === '' ? null : Number(draft.original_price)
  const pct = orig && price > 0 && orig > price ? Math.round(((orig - price) / orig) * 100) : null
  const origBad = orig !== null && price > 0 && orig <= price
  const grams = draft.unit_grams === '' ? null : Number(draft.unit_grams)
  const serv = draft.servings === '' ? null : Number(draft.servings)
  const unit = price > 0 && grams ? '100g당 ' + Math.round((price / grams) * 100).toLocaleString() + '원' : price > 0 && serv && serv > 1 ? '1인분 ' + Math.round(price / serv).toLocaleString() + '원' : null
  return (
    <div className="space-y-4">
      <div>
        <p className="field-label" id="p-cat-label">카테고리</p>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="p-cat-label">
          {CATS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={draft.category === c}
              onClick={() => onChange({ category: c })}
              className={'h-11 px-4 rounded-[4px] text-[0.9375rem] ' + (draft.category === c ? 'bg-text text-surface font-bold' : 'text-text-2 shadow-[inset_0_0_0_1px_#8F8777]')}
            >
              {c}
            </button>
          ))}
        </div>
        {draft.category === '기타' && <p className="mt-1.5 text-micro text-text-3">기타는 상품명으로 카테고리를 추정해 보여 줘요</p>}
      </div>
      <div>
        <label className="field-label flex justify-between" htmlFor="p-orig">
          <span>정가(원)</span>
          <span className="font-normal text-text-3">선택</span>
        </label>
        <input
          id="p-orig"
          className="field num"
          inputMode="numeric"
          placeholder="할인 전 가격"
          value={draft.original_price}
          onChange={(e) => onChange({ original_price: e.target.value.replace(/\D/g, '') })}
          aria-invalid={origBad}
          aria-describedby="p-orig-help"
        />
        <p id="p-orig-help" className={'mt-1.5 text-micro ' + (origBad ? 'text-danger font-semibold' : 'text-text-3')}>
          {origBad ? '정가는 판매가보다 커야 해요' : pct ? '고객 화면에 ' + pct + '% 할인과 취소선 정가가 보여요' : '판매가보다 높을 때만 할인으로 표시돼요'}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="field-label flex justify-between" htmlFor="p-grams">
            <span>단가 기준(g)</span>
            <span className="font-normal text-text-3">선택</span>
          </label>
          <input id="p-grams" className="field num" inputMode="numeric" placeholder="예: 500" value={draft.unit_grams} onChange={(e) => onChange({ unit_grams: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
        </div>
        <div>
          <label className="field-label flex justify-between" htmlFor="p-serv">
            <span>인분</span>
            <span className="font-normal text-text-3">선택</span>
          </label>
          <input id="p-serv" className="field num" inputMode="numeric" placeholder="밀키트 등" value={draft.servings} onChange={(e) => onChange({ servings: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
        </div>
      </div>
      <p className="-mt-2 text-micro text-text-3">{unit ? '고객 화면에 "' + unit + '"으로 보여요' : 'g을 넣으면 100g당 가격, 인분을 넣으면 1인분 가격이 보여요 (g 우선)'}</p>
    </div>
  )
}
