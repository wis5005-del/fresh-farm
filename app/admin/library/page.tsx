'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminApi, uploadAdminImage } from '@/lib/admin-client'
import type { Product, ProductTemplate, TaxType } from '@/types'
import { isScheduledFuture, publishLabel, todayKST } from '@/lib/kst'
import { digits, isMissingTable, shortDate, toInt, won } from '@/lib/admin-ui'
import { AdminShell, useAdminToast } from '@/components/admin/AdminShell'
import { Sheet } from '@/components/admin/Sheet'
import { CostTaxFields } from '@/components/admin/CostFields'
import { AliasField } from '@/components/admin/AliasField'
import { BarcodeField } from '@/components/admin/BarcodeField'
import { DetailFields, copyDetails, detailsFrom, detailsPayload, emptyDetails, type DetailDraft } from '@/components/admin/DetailFields'
import { ProductImage } from '@/components/ProductImage'
import { CalendarIcon, CheckIcon, ChevronRightIcon, ClockOutlineIcon, ImageIcon, PlusIcon, SearchIcon } from '@/components/Icons'
import {
  PUBLISH_NOW,
  PublishControl,
  publishInvalid,
  publishToISO,
  type PublishValue,
} from '@/components/PublishControl'

type Pick = { price: string; stock: string; cost: string; tax: TaxType }
type TemplateDraft = {
  id?: string
  name: string
  description: string
  default_price: string
  default_stock: string
  cost_price: string
  tax_type: TaxType
  image_url: string
  aliases: string[]
  barcode: string
  details: DetailDraft
}
type ImportRow = {
  key: string
  include: boolean
  name: string
  description: string | null
  image_url: string | null
  price: string
  stock: string
  cost: string
  tax: TaxType
  sort_order: number | null
  aliases: string[]
  barcode: string | null
  details: ReturnType<typeof copyDetails>
}

/** 여러 상품 등록 실패 메시지 */
function registerErrorText(error: string) {
  if (error.startsWith('barcode_conflict')) {
    const name = error.split(':').slice(1).join(':').trim()
    return `같은 판매일에 같은 바코드 상품이 있어요${name ? ` (${name})` : ''}`
  }
  return '등록하지 못했어요. 다시 시도해 주세요'
}

export default function LibraryPage() {
  return <LibraryShell />
}

// 하단 등록 바 유무에 따라 토스트 위치가 달라져서 바깥에서 상태를 함께 둡니다.
function LibraryShell() {
  const [bar, setBar] = useState(false)
  return (
    <AdminShell title="상품 올리기" backHref="/admin" toastBelow={bar}>
      <Library onBar={setBar} />
    </AdminShell>
  )
}

function publishText(v: PublishValue, date: string) {
  if (v.mode === 'now') return '바로 공개'
  const iso = publishToISO(v)
  return iso ? `예약 ${publishLabel(iso, date)}` : '예약 시간 입력'
}

function Library({ onBar }: { onBar: (v: boolean) => void }) {
  const showToast = useAdminToast()

  const [today, setToday] = useState('')
  const [date, setDate] = useState('')
  const [query, setQuery] = useState('')
  const [publish, setPublish] = useState<PublishValue>(PUBLISH_NOW)
  const [pubSheet, setPubSheet] = useState(false)

  const [templates, setTemplates] = useState<ProductTemplate[]>([])
  const [onSaleNames, setOnSaleNames] = useState<Set<string>>(new Set())
  const [saleCount, setSaleCount] = useState(0)
  const [loadedFor, setLoadedFor] = useState('')
  const [tableMissing, setTableMissing] = useState(false)

  const [picked, setPicked] = useState<Record<string, Pick>>({})
  const [busy, setBusy] = useState(false)

  const [draft, setDraft] = useState<TemplateDraft | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [importSheet, setImportSheet] = useState<{ source: string; rows: ImportRow[] } | null>(null)
  const [importLoading, setImportLoading] = useState(false)
  const [importPub, setImportPub] = useState(false)

  useEffect(() => {
    // 오늘 날짜·URL 값은 브라우저에서만 알 수 있어서 마운트 후에 초기화합니다 (프리렌더와 일치)
    const t = todayKST()
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToday(t)
    const q = new URLSearchParams(window.location.search).get('date')
    setDate(q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : t)
  }, [])

  const loadTemplates = useCallback(async () => {
    const r = await adminApi<{ templates: ProductTemplate[] }>('/api/admin/templates')
    if (!r.ok) {
      const missing = isMissingTable({ message: r.error })
      setTableMissing(missing)
      if (!missing) showToast('라이브러리를 불러오지 못했어요', 'error')
      setTemplates([])
      return
    }
    setTableMissing(false)
    setTemplates(r.data.templates || [])
  }, [showToast])

  const loadSale = useCallback(
    async (d: string) => {
      const r = await adminApi<{ products: { id: string; name: string }[] }>(`/api/admin/products?date=${d}&templates=0`)
      if (!r.ok) showToast('판매 상품을 불러오지 못했어요', 'error')
      const rows = r.ok ? r.data.products : []
      setSaleCount(rows.length)
      setOnSaleNames(new Set(rows.map((r) => r.name.trim())))
    },
    [showToast]
  )

  useEffect(() => {
    if (!date) return
    let alive = true
    Promise.resolve()
      .then(() => Promise.all([loadTemplates(), loadSale(date)]))
      .finally(() => {
        if (alive) setLoadedFor(date)
      })
    return () => {
      alive = false
    }
  }, [date, loadTemplates, loadSale])

  const loading = loadedFor !== date

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return templates
    return templates.filter((t) => t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q))
  }, [templates, query])

  const pickedIds = Object.keys(picked)
  const pickInvalid = pickedIds.some((id) => Number.isNaN(toInt(picked[id].price)) || Number.isNaN(toInt(picked[id].stock)))
  const showBar = pickedIds.length > 0
  useEffect(() => onBar(showBar), [showBar, onBar])

  function togglePick(t: ProductTemplate) {
    setPicked((prev) => {
      const next = { ...prev }
      if (next[t.id]) delete next[t.id]
      else
        next[t.id] = {
          price: t.default_price != null ? String(t.default_price) : '',
          stock: t.default_stock != null ? String(t.default_stock) : '',
          cost: t.cost_price != null ? String(t.cost_price) : '',
          tax: t.tax_type === 'exempt' ? 'exempt' : 'taxable',
        }
      return next
    })
  }
  const setPick = (id: string, field: 'price' | 'stock' | 'cost', value: string) =>
    setPicked((prev) => ({ ...prev, [id]: { ...prev[id], [field]: digits(value) } }))
  const setPickTax = (id: string, tax: TaxType) => setPicked((prev) => ({ ...prev, [id]: { ...prev[id], tax } }))

  const doneToast = (n: number, publishAt: string | null) =>
    showToast(
      publishAt && isScheduledFuture(publishAt)
        ? `${n}개를 ${publishLabel(publishAt, date)}에 공개하도록 예약했어요`
        : `${n}개 등록했어요`
    )

  async function registerPicked() {
    if (!showBar || pickInvalid || busy || publishInvalid(publish)) return
    const publishAt = publishToISO(publish) ?? null
    setBusy(true)
    const byId = new Map(templates.map((t) => [t.id, t]))
    const rows = pickedIds
      .map((id) => byId.get(id))
      .filter((t): t is ProductTemplate => !!t)
      .map((t) => ({
        name: t.name,
        description: t.description,
        image_url: t.image_url,
        ...copyDetails(t),
        price: toInt(picked[t.id].price),
        stock: toInt(picked[t.id].stock),
        cost_price: picked[t.id].cost === '' ? null : toInt(picked[t.id].cost),
        tax_type: picked[t.id].tax,
        aliases: t.aliases ?? [],
        barcode: t.barcode ?? null,
        sale_date: date,
        is_active: true,
        publish_at: publishAt,
      }))
    const res = await adminApi('/api/admin/products', { method: 'POST', body: { items: rows, atomic: true } })
    setBusy(false)
    if (!res.ok) {
      showToast(registerErrorText(res.error), 'error')
      return
    }
    setPicked({})
    await loadSale(date)
    doneToast(rows.length, publishAt)
  }

  // ───────── 라이브러리 상품 추가·수정 ─────────
  const openNewTemplate = () =>
    setDraft({ name: '', description: '', default_price: '', default_stock: '', cost_price: '', tax_type: 'taxable', image_url: '', aliases: [], barcode: '', details: emptyDetails() })
  const openEditTemplate = (t: ProductTemplate) =>
    setDraft({
      id: t.id,
      name: t.name,
      description: t.description || '',
      default_price: t.default_price != null ? String(t.default_price) : '',
      default_stock: t.default_stock != null ? String(t.default_stock) : '',
      cost_price: t.cost_price != null ? String(t.cost_price) : '',
      tax_type: t.tax_type === 'exempt' ? 'exempt' : 'taxable',
      image_url: t.image_url || '',
      aliases: t.aliases ?? [],
      barcode: t.barcode ?? '',
      details: detailsFrom(t),
    })

  async function uploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !draft) return
    if (file.size > 10 * 1024 * 1024) {
      showToast('10MB 이하 사진만 올릴 수 있어요', 'error')
      return
    }
    setUploading(true)
    const url = await uploadAdminImage(file, 'templates')
    setUploading(false)
    if (!url) {
      showToast('사진을 올리지 못했어요', 'error')
      return
    }
    setDraft((d) => (d ? { ...d, image_url: url } : d))
  }

  async function saveTemplate(e: React.FormEvent) {
    e.preventDefault()
    if (!draft || busy) return
    const name = draft.name.trim()
    if (!name) return
    setBusy(true)
    const row = {
      name,
      description: draft.description.trim() || null,
      image_url: draft.image_url || null,
      default_price: draft.default_price === '' ? null : Number(draft.default_price),
      default_stock: draft.default_stock === '' ? null : Number(draft.default_stock),
      cost_price: draft.cost_price === '' ? null : Number(draft.cost_price),
      tax_type: draft.tax_type,
      aliases: draft.aliases,
      barcode: draft.barcode.trim() || null,
      ...detailsPayload(draft.details),
    }
    const res = draft.id
      ? await adminApi(`/api/admin/templates/${draft.id}`, { method: 'PATCH', body: row })
      : await adminApi('/api/admin/templates', { method: 'POST', body: row })
    setBusy(false)
    if (!res.ok) {
      showToast(
        isMissingTable({ message: res.error })
          ? 'product_templates 테이블이 아직 없어요'
          : res.error.startsWith('barcode must')
            ? '바코드는 영문·숫자로만 입력해 주세요'
            : '저장하지 못했어요',
        'error'
      )
      return
    }
    setDraft(null)
    await loadTemplates()
    showToast(draft.id ? '수정했어요' : '라이브러리에 추가했어요')
  }

  async function deleteTemplate() {
    if (!draft?.id || busy) return
    if (!confirm(`'${draft.name}'을(를) 라이브러리에서 삭제할까요?\n이미 올린 판매 상품은 그대로 남아요.`)) return
    setBusy(true)
    const res = await adminApi(`/api/admin/templates/${draft.id}`, { method: 'DELETE' })
    setBusy(false)
    if (!res.ok) {
      showToast('삭제하지 못했어요', 'error')
      return
    }
    const id = draft.id
    setPicked((p) => {
      const n = { ...p }
      delete n[id]
      return n
    })
    setDraft(null)
    await loadTemplates()
    showToast('삭제했어요')
  }

  // ───────── 어제 상품 불러오기 ─────────
  async function openImport() {
    if (importLoading) return
    setImportLoading(true)
    const r = await adminApi<{ date: string | null; products: Product[] }>(`/api/admin/products?before=${date}&templates=0`)
    setImportLoading(false)
    if (!r.ok || !r.data.date) {
      showToast(!r.ok ? '불러오지 못했어요' : `${shortDate(date)} 이전 상품이 없어요`, 'error')
      return
    }
    const source = r.data.date
    const rows = r.data.products
    setImportPub(false)
    setImportSheet({
      source,
      rows: (rows as Product[]).map((p) => ({
        key: p.id,
        include: !onSaleNames.has(p.name.trim()),
        name: p.name,
        description: p.description,
        image_url: p.image_url,
        price: String(p.price),
        stock: String(p.stock),
        cost: p.cost_price != null ? String(p.cost_price) : '',
        tax: p.tax_type === 'exempt' ? 'exempt' : 'taxable',
        sort_order: p.sort_order ?? null,
        aliases: p.aliases ?? [],
        barcode: p.barcode ?? null,
        details: copyDetails(p),
      })),
    })
  }

  const setImportRow = (key: string, patch: Partial<ImportRow>) =>
    setImportSheet((s) => (s ? { ...s, rows: s.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) } : s))

  const importChosen = importSheet?.rows.filter((r) => r.include) ?? []
  const importInvalid = importChosen.some((r) => Number.isNaN(toInt(r.price)) || Number.isNaN(toInt(r.stock)))

  async function confirmImport() {
    if (!importSheet || importChosen.length === 0 || importInvalid || busy || publishInvalid(publish)) return
    const publishAt = publishToISO(publish) ?? null
    setBusy(true)
    const rows = importChosen.map((r) => ({
      name: r.name,
      description: r.description,
      image_url: r.image_url,
      price: toInt(r.price),
      stock: toInt(r.stock),
      cost_price: r.cost === '' ? null : toInt(r.cost),
      tax_type: r.tax,
      aliases: r.aliases,
      barcode: r.barcode,
      sale_date: date,
      is_active: true,
      publish_at: publishAt,
      ...(r.sort_order != null ? { sort_order: r.sort_order } : {}),
      ...r.details,
    }))
    const res = await adminApi('/api/admin/products', { method: 'POST', body: { items: rows, atomic: true } })
    setBusy(false)
    if (!res.ok) {
      showToast(registerErrorText(res.error), 'error')
      return
    }
    setImportSheet(null)
    await loadSale(date)
    doneToast(rows.length, publishAt)
  }

  const chip =
    'h-11 px-3.5 rounded-xl bg-surface shadow-[inset_0_0_0_1px_var(--line)] inline-flex items-center gap-2 text-body font-semibold text-text active:scale-[0.98] transition-transform'

  return (
    <main className={`container-narrow pt-4 ${showBar ? 'pb-32' : 'pb-12'}`}>
      {/* 날짜 · 공개 시간 */}
      <div className="flex gap-2">
        <label className={`${chip} relative flex-1 min-w-0 cursor-pointer`}>
          <CalendarIcon className="w-4 h-4 text-text-3 shrink-0" />
          <span className="truncate">{shortDate(date)}</span>
          {date === today && <span className="text-caption font-semibold text-accent">오늘</span>}
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer"
            aria-label="판매일 선택"
          />
        </label>
        <button type="button" onClick={() => setPubSheet(true)} className={`${chip} flex-1 min-w-0`} aria-label="공개 시간 설정">
          <ClockOutlineIcon className="w-4 h-4 text-text-3 shrink-0" />
          <span className={`truncate ${publish.mode === 'scheduled' ? 'text-amber-700' : ''}`}>{publishText(publish, date)}</span>
        </button>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={openImport} disabled={importLoading} className="btn btn-secondary !h-11 !px-3 text-body">
          {importLoading ? '불러오는 중…' : '어제 상품 불러오기'}
        </button>
        <a href={`/admin/products?date=${date}`} className="btn btn-secondary !h-11 !px-3 text-body justify-between">
          <span>
            판매 상품 <span className="num text-accent">{saleCount}</span>
          </span>
          <ChevronRightIcon className="w-4 h-4 text-text-4" />
        </a>
      </div>

      {tableMissing && (
        <div className="mt-4 rounded-2xl bg-danger-soft text-danger p-4 text-caption leading-5">
          라이브러리 테이블이 아직 없어요. <code className="font-mono">20261209010000_product_templates.sql</code>을 Supabase에서 실행해 주세요.
        </div>
      )}

      {/* 라이브러리 */}
      <div className="mt-5 flex gap-2">
        <div className="relative flex-1">
          <SearchIcon className="w-5 h-5 text-text-4 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input className="field !min-h-11 !py-2.5 !pl-11" placeholder="상품 검색" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="상품 검색" />
        </div>
        <button type="button" onClick={openNewTemplate} className="btn btn-secondary !h-11 shrink-0 !px-3.5" disabled={tableMissing} aria-label="라이브러리에 새 상품 추가">
          <PlusIcon className="w-5 h-5" /> 새 상품
        </button>
      </div>

      {loading ? (
        <div className="mt-3 space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-20 rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-14 text-center">
          <p className="text-headline font-semibold text-text">{templates.length === 0 ? '라이브러리가 비어 있어요' : '검색 결과가 없어요'}</p>
          {templates.length === 0 && !tableMissing && (
            <button type="button" onClick={openNewTemplate} className="btn btn-primary !w-auto px-6 mt-5 mx-auto">
              첫 상품 추가
            </button>
          )}
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {filtered.map((t) => {
            const sel = picked[t.id]
            const already = onSaleNames.has(t.name.trim())
            return (
              <li key={t.id} className={`card overflow-hidden transition-shadow ${sel ? '!shadow-[0_0_0_2px_var(--accent)]' : ''}`}>
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => togglePick(t)}
                    aria-pressed={!!sel}
                    aria-label={`${t.name} 선택`}
                    className="flex items-center gap-3 flex-1 min-w-0 p-3 text-left"
                  >
                    <span
                      className={`w-6 h-6 rounded-full grid place-items-center shrink-0 transition-colors ${
                        sel ? 'bg-accent text-white' : 'shadow-[inset_0_0_0_1.5px_var(--line)] text-transparent'
                      }`}
                    >
                      <CheckIcon className="w-4 h-4" strokeWidth={2.5} />
                    </span>
                    <ProductImage src={t.image_url} alt={t.name} className="w-14 h-14 rounded-xl shrink-0" iconClassName="w-5 h-5" />
                    <span className="min-w-0">
                      <span className="block text-body font-semibold text-text truncate">{t.name}</span>
                      <span className="block text-caption text-text-3 num truncate">
                        {t.default_price != null ? won(t.default_price) : '가격 미정'}
                        {t.tax_type === 'exempt' ? ' · 면세' : ''}
                        {already ? ' · 등록됨' : ''}
                      </span>
                    </span>
                  </button>
                  <button type="button" onClick={() => openEditTemplate(t)} className="text-caption font-semibold text-text-3 px-3 h-12 shrink-0">
                    편집
                  </button>
                </div>
                {sel && (
                  <div className="grid grid-cols-2 gap-2 px-3 pb-3 fade-up">
                    <label className="block">
                      <span className="text-micro font-semibold text-text-3">가격(원)</span>
                      <input className="field num mt-1 !min-h-11 !py-2" inputMode="numeric" value={sel.price} onChange={(e) => setPick(t.id, 'price', e.target.value)} placeholder="0" />
                    </label>
                    <label className="block">
                      <span className="text-micro font-semibold text-text-3">재고(개)</span>
                      <input className="field num mt-1 !min-h-11 !py-2" inputMode="numeric" value={sel.stock} onChange={(e) => setPick(t.id, 'stock', e.target.value)} placeholder="0" />
                    </label>
                    <div className="col-span-2">
                      <CostTaxFields
                        idPrefix={`pick-${t.id}`}
                        cost={sel.cost}
                        tax={sel.tax}
                        onCost={(v) => setPick(t.id, 'cost', v)}
                        onTax={(v) => setPickTax(t.id, v)}
                        compact
                        hint={false}
                      />
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {/* 하단 등록 바 */}
      {showBar && (
        <div className="fixed inset-x-0 bottom-0 z-40 bg-surface/95 backdrop-blur border-t border-line-soft safe-bottom pt-3">
          <div className="container-narrow flex gap-2">
            <button type="button" onClick={() => setPicked({})} className="btn btn-secondary !h-14 shrink-0">
              해제
            </button>
            <button type="button" onClick={registerPicked} disabled={busy || pickInvalid || publishInvalid(publish)} className="btn btn-primary">
              {busy
                ? '등록 중…'
                : pickInvalid
                  ? '가격·재고를 입력하세요'
                  : publishInvalid(publish)
                    ? '공개 시간을 입력하세요'
                    : `${pickedIds.length}개 ${publish.mode === 'scheduled' ? '예약 ' : ''}등록`}
            </button>
          </div>
        </div>
      )}

      {/* 공개 시간 시트 */}
      {pubSheet && (
        <Sheet
          title="공개 시간"
          onClose={() => setPubSheet(false)}
          footer={
            <button type="button" className="btn btn-primary" onClick={() => setPubSheet(false)} disabled={publishInvalid(publish)}>
              확인
            </button>
          }
        >
          <PublishControl value={publish} onChange={setPublish} saleDate={date} />
        </Sheet>
      )}

      {/* 라이브러리 상품 추가·편집 */}
      {draft && (
        <Sheet
          title={draft.id ? '상품 편집' : '새 상품'}
          onClose={() => !busy && setDraft(null)}
          footer={
            <button type="submit" form="tpl-form" className="btn btn-primary" disabled={busy || uploading || !draft.name.trim()}>
              {busy ? '저장 중…' : draft.id ? '저장' : '추가'}
            </button>
          }
        >
          <form id="tpl-form" onSubmit={saveTemplate} className="space-y-4">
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
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={uploadPhoto} />
            </div>
            <div>
              <label className="field-label" htmlFor="t-name">
                상품명
              </label>
              <input id="t-name" className="field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="예) 제주 감귤 3kg" required />
            </div>
            <AliasField id="t-alias" value={draft.aliases} onChange={(v) => setDraft({ ...draft, aliases: v })} />
            <BarcodeField
              id="t-barcode"
              value={draft.barcode}
              onChange={(v) => setDraft({ ...draft, barcode: v })}
              hint="스캐너로 찍거나 숫자를 입력하세요. 이 상품을 올리면 바코드도 함께 들어가요."
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label" htmlFor="t-price">
                  기본 가격(원)
                </label>
                <input id="t-price" className="field num" inputMode="numeric" value={draft.default_price} onChange={(e) => setDraft({ ...draft, default_price: digits(e.target.value) })} placeholder="0" />
              </div>
              <div>
                <label className="field-label" htmlFor="t-stock">
                  기본 재고(개)
                </label>
                <input id="t-stock" className="field num" inputMode="numeric" value={draft.default_stock} onChange={(e) => setDraft({ ...draft, default_stock: digits(e.target.value) })} placeholder="선택" />
              </div>
            </div>
            <CostTaxFields
              idPrefix="t"
              cost={draft.cost_price}
              tax={draft.tax_type}
              onCost={(v) => setDraft({ ...draft, cost_price: v })}
              onTax={(v) => setDraft({ ...draft, tax_type: v })}
              costLabel="기본 매입가(원)"
            />
            <DetailFields key={draft.id || 'new'} idPrefix="t" value={draft.details} onChange={(v) => setDraft({ ...draft, details: v })} />
            <div>
              <label className="field-label" htmlFor="t-desc">
                설명 <span className="font-normal text-text-4">선택</span>
              </label>
              <input id="t-desc" className="field" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="예) 1박스" />
            </div>
            {draft.id && (
              <button type="button" onClick={deleteTemplate} disabled={busy} className="w-full h-11 text-body font-semibold text-danger">
                라이브러리에서 삭제
              </button>
            )}
          </form>
        </Sheet>
      )}

      {/* 어제 상품 불러오기 */}
      {importSheet && (
        <Sheet
          title="어제 상품 불러오기"
          subtitle={`${shortDate(importSheet.source)} → ${shortDate(date)}`}
          onClose={() => !busy && setImportSheet(null)}
          footer={
            <button type="button" className="btn btn-primary" onClick={confirmImport} disabled={busy || importChosen.length === 0 || importInvalid || publishInvalid(publish)}>
              {busy
                ? '등록 중…'
                : importInvalid
                  ? '가격·재고를 입력하세요'
                  : publishInvalid(publish)
                    ? '공개 시간을 입력하세요'
                    : `${importChosen.length}개 ${publish.mode === 'scheduled' ? '예약 ' : ''}등록`}
            </button>
          }
        >
          <div className="mb-3 rounded-2xl bg-surface shadow-[inset_0_0_0_1px_var(--line-soft)]">
            <button type="button" onClick={() => setImportPub((v) => !v)} className="w-full h-12 px-4 flex items-center justify-between text-body" aria-expanded={importPub}>
              <span className="text-text-3">공개 시간</span>
              <span className={`font-semibold ${publish.mode === 'scheduled' ? 'text-amber-700' : 'text-text'}`}>{publishText(publish, date)}</span>
            </button>
            {importPub && (
              <div className="px-4 pb-4">
                <PublishControl value={publish} onChange={setPublish} saleDate={date} />
              </div>
            )}
          </div>
          <ul className="space-y-2">
            {importSheet.rows.map((r) => (
              <li key={r.key} className={`rounded-2xl p-3 ${r.include ? 'bg-surface shadow-[0_0_0_1px_var(--line)]' : 'bg-fill'}`}>
                <button type="button" onClick={() => setImportRow(r.key, { include: !r.include })} aria-pressed={r.include} className="flex items-center gap-3 w-full text-left">
                  <span className={`w-6 h-6 rounded-full grid place-items-center shrink-0 ${r.include ? 'bg-accent text-white' : 'shadow-[inset_0_0_0_1.5px_var(--line)] text-transparent'}`}>
                    <CheckIcon className="w-4 h-4" strokeWidth={2.5} />
                  </span>
                  <ProductImage src={r.image_url} alt={r.name} className="w-11 h-11 rounded-lg shrink-0" iconClassName="w-4 h-4" dim={!r.include} />
                  <span className="min-w-0">
                    <span className={`block text-body font-semibold truncate ${r.include ? 'text-text' : 'text-text-3'}`}>{r.name}</span>
                    {onSaleNames.has(r.name.trim()) && <span className="block text-micro font-semibold text-accent">이미 등록됨</span>}
                  </span>
                </button>
                {r.include && (
                  <div className="grid grid-cols-2 gap-2 mt-2.5">
                    <label className="block">
                      <span className="text-micro font-semibold text-text-3">가격(원)</span>
                      <input className="field num mt-1 !min-h-11 !py-2" inputMode="numeric" value={r.price} onChange={(e) => setImportRow(r.key, { price: digits(e.target.value) })} />
                    </label>
                    <label className="block">
                      <span className="text-micro font-semibold text-text-3">재고(개)</span>
                      <input className="field num mt-1 !min-h-11 !py-2" inputMode="numeric" value={r.stock} onChange={(e) => setImportRow(r.key, { stock: digits(e.target.value) })} />
                    </label>
                    <div className="col-span-2">
                      <CostTaxFields
                        idPrefix={`imp-${r.key}`}
                        cost={r.cost}
                        tax={r.tax}
                        onCost={(v) => setImportRow(r.key, { cost: v })}
                        onTax={(v) => setImportRow(r.key, { tax: v })}
                        compact
                        hint={false}
                      />
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </main>
  )
}
