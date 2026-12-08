'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import type { Product, ProductTemplate } from '@/types'
import { todayKST, publishLabel, isScheduledFuture } from '@/lib/kst'
import { PublishControl, PUBLISH_NOW, publishFromISO, publishToISO, publishInvalid, type PublishValue } from '@/components/PublishControl'
import { ProductImage } from '@/components/ProductImage'
import { Toast, useToast } from '@/components/Toast'
import { BackIcon, CheckIcon, CloseIcon, ImageIcon, PlusIcon, SearchIcon } from '@/components/Icons'

const ADMIN_PASSWORD = '1234'

type Tab = 'library' | 'sale'
type Pick = { price: string; stock: string }
type TemplateDraft = {
  id?: string
  name: string
  description: string
  default_price: string
  default_stock: string
  image_url: string
}
type ImportRow = {
  key: string
  include: boolean
  name: string
  description: string | null
  image_url: string | null
  price: string
  stock: string
  sort_order: number | null
}

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`
const digits = (v: string) => v.replace(/[^\d]/g, '')
const toInt = (v: string) => (v === '' ? NaN : Number(v))

function shortDate(d: string) {
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  const w = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, m - 1, day)).getUTCDay()]
  return `${m}월 ${day}일 (${w})`
}

function isMissingTable(err: { message?: string; code?: string } | null) {
  if (!err) return false
  return err.code === 'PGRST205' || err.code === '42P01' || /product_templates/.test(err.message || '')
}

export default function ProductLibraryPage() {
  const [ready, setReady] = useState(false)
  const [authed, setAuthed] = useState(false)
  const [password, setPassword] = useState('')

  const [today, setToday] = useState('')
  const [date, setDate] = useState('')
  const [tab, setTab] = useState<Tab>('library')
  const [query, setQuery] = useState('')

  const [templates, setTemplates] = useState<ProductTemplate[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [tableMissing, setTableMissing] = useState(false)

  const [picked, setPicked] = useState<Record<string, Pick>>({})
  const [busy, setBusy] = useState(false)
  const [publish, setPublish] = useState<PublishValue>(PUBLISH_NOW)
  const [pubEdit, setPubEdit] = useState<{ product: Product; value: PublishValue } | null>(null)

  const [draft, setDraft] = useState<TemplateDraft | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [importSheet, setImportSheet] = useState<{ source: string; rows: ImportRow[] } | null>(null)
  const [importLoading, setImportLoading] = useState(false)

  const { toast, visible, showToast } = useToast()

  useEffect(() => {
    const t = todayKST()
    setToday(t)
    setDate(t)
    setAuthed(localStorage.getItem('admin_auth') === 'true')
    setReady(true)
  }, [])

  const loadTemplates = useCallback(async () => {
    const supabase = createClient()
    const { data, error } = await supabase.from('product_templates').select('*').order('name', { ascending: true })
    if (error) {
      setTableMissing(isMissingTable(error))
      if (!isMissingTable(error)) showToast('라이브러리를 불러오지 못했어요', 'error')
      setTemplates([])
      return
    }
    setTableMissing(false)
    setTemplates((data || []) as ProductTemplate[])
  }, [showToast])

  const loadProducts = useCallback(
    async (d: string) => {
      const supabase = createClient()
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('sale_date', d)
        .order('sort_order', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true })
      if (error) showToast('판매 상품을 불러오지 못했어요', 'error')
      setProducts((data || []) as Product[])
    },
    [showToast]
  )

  useEffect(() => {
    if (!authed || !date) return
    let alive = true
    setLoading(true)
    Promise.all([loadTemplates(), loadProducts(date)]).finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [authed, date, loadTemplates, loadProducts])

  // 이미 해당 날짜에 같은 이름으로 등록된 상품
  const onSale = useMemo(() => new Set(products.map((p) => p.name.trim())), [products])
  const templateNames = useMemo(() => new Set(templates.map((t) => t.name.trim())), [templates])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return templates
    return templates.filter((t) => t.name.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q))
  }, [templates, query])

  const pickedIds = Object.keys(picked)

  function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    if (password === ADMIN_PASSWORD) {
      localStorage.setItem('admin_auth', 'true')
      setAuthed(true)
    } else {
      showToast('비밀번호가 틀렸어요', 'error')
    }
  }

  function togglePick(t: ProductTemplate) {
    setPicked((prev) => {
      const next = { ...prev }
      if (next[t.id]) delete next[t.id]
      else
        next[t.id] = {
          price: t.default_price != null ? String(t.default_price) : '',
          stock: t.default_stock != null ? String(t.default_stock) : '',
        }
      return next
    })
  }

  function setPick(id: string, field: keyof Pick, value: string) {
    setPicked((prev) => ({ ...prev, [id]: { ...prev[id], [field]: digits(value) } }))
  }

  const pickInvalid = pickedIds.some((id) => Number.isNaN(toInt(picked[id].price)) || Number.isNaN(toInt(picked[id].stock)))

  async function registerPicked() {
    if (pickedIds.length === 0 || pickInvalid || busy || publishInvalid(publish)) return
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
        price: toInt(picked[t.id].price),
        stock: toInt(picked[t.id].stock),
        sale_date: date,
        is_active: true,
        publish_at: publishAt,
      }))
    const { error } = await createClient().from('products').insert(rows)
    setBusy(false)
    if (error) {
      showToast('등록하지 못했어요. 다시 시도해 주세요', 'error')
      return
    }
    setPicked({})
    await loadProducts(date)
    setTab('sale')
    showToast(
      publishAt && isScheduledFuture(publishAt)
        ? `${rows.length}개를 ${publishLabel(publishAt, date)}에 공개하도록 예약했어요`
        : `${shortDate(date)}에 ${rows.length}개 등록했어요`
    )
  }

  // ───────── 템플릿 추가·수정 ─────────
  function openNewTemplate() {
    setDraft({ name: '', description: '', default_price: '', default_stock: '', image_url: '' })
  }
  function openEditTemplate(t: ProductTemplate) {
    setDraft({
      id: t.id,
      name: t.name,
      description: t.description || '',
      default_price: t.default_price != null ? String(t.default_price) : '',
      default_stock: t.default_stock != null ? String(t.default_stock) : '',
      image_url: t.image_url || '',
    })
  }

  async function uploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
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
    const path = `templates/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    const { error } = await supabase.storage.from('product-images').upload(path, file, { contentType: file.type || undefined })
    setUploading(false)
    if (error) {
      showToast('사진을 올리지 못했어요', 'error')
      return
    }
    const url = supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl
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
    }
    const supabase = createClient()
    const { error } = draft.id
      ? await supabase.from('product_templates').update(row).eq('id', draft.id)
      : await supabase.from('product_templates').insert(row)
    setBusy(false)
    if (error) {
      showToast(isMissingTable(error) ? 'product_templates 테이블이 아직 없어요' : '저장하지 못했어요', 'error')
      return
    }
    setDraft(null)
    await loadTemplates()
    showToast(draft.id ? '수정했어요' : '라이브러리에 추가했어요')
  }

  async function deleteTemplate() {
    if (!draft?.id || busy) return
    if (!confirm(`'${draft.name}'을(를) 라이브러리에서 삭제할까요?\n이미 등록된 판매 상품은 그대로 남아요.`)) return
    setBusy(true)
    const { error } = await createClient().from('product_templates').delete().eq('id', draft.id)
    setBusy(false)
    if (error) {
      showToast('삭제하지 못했어요', 'error')
      return
    }
    setPicked((p) => {
      const n = { ...p }
      delete n[draft.id!]
      return n
    })
    setDraft(null)
    await loadTemplates()
    showToast('삭제했어요')
  }

  // ───────── 판매 상품 → 템플릿 ─────────
  async function saveProductAsTemplate(p: Product) {
    if (busy) return
    setBusy(true)
    const { error } = await createClient()
      .from('product_templates')
      .insert({
        name: p.name,
        description: p.description,
        image_url: p.image_url,
        default_price: p.price,
        default_stock: p.stock,
      })
    setBusy(false)
    if (error) {
      showToast(isMissingTable(error) ? 'product_templates 테이블이 아직 없어요' : '저장하지 못했어요', 'error')
      return
    }
    await loadTemplates()
    showToast(`'${p.name}' 라이브러리에 저장했어요`)
  }

  async function toggleActive(p: Product) {
    const { error } = await createClient().from('products').update({ is_active: !p.is_active }).eq('id', p.id)
    if (error) {
      showToast('바꾸지 못했어요', 'error')
      return
    }
    setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, is_active: !p.is_active } : x)))
  }

  async function savePublishEdit() {
    if (!pubEdit || busy || publishInvalid(pubEdit.value)) return
    const at = publishToISO(pubEdit.value) ?? null
    setBusy(true)
    const { error } = await createClient().from('products').update({ publish_at: at }).eq('id', pubEdit.product.id)
    setBusy(false)
    if (error) {
      showToast('공개 시간을 바꾸지 못했어요', 'error')
      return
    }
    setProducts((list) => list.map((x) => (x.id === pubEdit.product.id ? { ...x, publish_at: at } : x)))
    setPubEdit(null)
    showToast(at && isScheduledFuture(at) ? `${publishLabel(at, date)}에 공개돼요` : '바로 공개로 바꿨어요')
  }

  // ───────── 어제 상품 불러오기 ─────────
  async function openImport() {
    if (importLoading) return
    setImportLoading(true)
    const supabase = createClient()
    const { data: last, error } = await supabase
      .from('products')
      .select('sale_date')
      .lt('sale_date', date)
      .order('sale_date', { ascending: false })
      .limit(1)
    if (error || !last || last.length === 0 || !last[0].sale_date) {
      setImportLoading(false)
      showToast(error ? '불러오지 못했어요' : `${shortDate(date)} 이전 판매 상품이 없어요`, 'error')
      return
    }
    const source = last[0].sale_date as string
    const { data: rows, error: e2 } = await supabase
      .from('products')
      .select('*')
      .eq('sale_date', source)
      .order('sort_order', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true })
    setImportLoading(false)
    if (e2 || !rows) {
      showToast('불러오지 못했어요', 'error')
      return
    }
    setImportSheet({
      source,
      rows: (rows as Product[]).map((p) => ({
        key: p.id,
        include: !onSale.has(p.name.trim()),
        name: p.name,
        description: p.description,
        image_url: p.image_url,
        price: String(p.price),
        stock: String(p.stock),
        sort_order: p.sort_order ?? null,
      })),
    })
  }

  function setImportRow(key: string, patch: Partial<ImportRow>) {
    setImportSheet((s) => (s ? { ...s, rows: s.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) } : s))
  }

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
      sale_date: date,
      is_active: true,
      publish_at: publishAt,
      ...(r.sort_order != null ? { sort_order: r.sort_order } : {}),
    }))
    const { error } = await createClient().from('products').insert(rows)
    setBusy(false)
    if (error) {
      showToast('등록하지 못했어요. 다시 시도해 주세요', 'error')
      return
    }
    setImportSheet(null)
    await loadProducts(date)
    setTab('sale')
    showToast(
      publishAt && isScheduledFuture(publishAt)
        ? `${rows.length}개를 ${publishLabel(publishAt, date)}에 공개하도록 예약했어요`
        : `${rows.length}개를 ${shortDate(date)}에 등록했어요`
    )
  }

  // ───────── 화면 ─────────
  if (!ready) {
    return <main className="min-h-dvh bg-bg" />
  }

  if (!authed) {
    return (
      <main className="min-h-dvh bg-bg grid place-items-center px-5">
        <form onSubmit={handleLogin} className="card w-full max-w-sm p-6 fade-up">
          <h1 className="text-title font-bold text-text">관리자 로그인</h1>
          <p className="mt-1 text-caption text-text-3">상품 라이브러리</p>
          <label className="field-label mt-6" htmlFor="pw">
            비밀번호
          </label>
          <input
            id="pw"
            type="password"
            className="field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            required
          />
          <button type="submit" className="btn btn-primary mt-4">
            로그인
          </button>
        </form>
        <Toast toast={toast} visible={visible} />
      </main>
    )
  }

  const bottomBar = tab === 'library' && pickedIds.length > 0

  return (
    <main className={`min-h-dvh bg-bg ${bottomBar ? 'pb-28' : 'pb-10'}`}>
      {/* 헤더 */}
      <header className="sticky top-0 z-30 bg-bg/90 backdrop-blur border-b border-line-soft">
        <div className="container-narrow flex items-center h-14 gap-1 !px-3">
          <a href="/admin/products" className="icon-btn" aria-label="상품 관리로">
            <BackIcon className="w-6 h-6" />
          </a>
          <h1 className="text-headline font-bold text-text flex-1">상품 라이브러리</h1>
          <a href="/admin" className="text-caption font-semibold text-text-2 px-3 h-11 grid place-items-center rounded-xl hover:bg-fill">
            주문 관리
          </a>
        </div>
      </header>

      <div className="container-narrow pt-5">
        {/* 판매일 */}
        <section className="card p-4 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-micro font-semibold text-text-3">판매일 (한국 시간)</p>
            <p className="text-headline font-bold text-text mt-0.5">
              {shortDate(date)}
              {date === today && <span className="ml-2 text-caption font-semibold text-accent">오늘</span>}
            </p>
          </div>
          <label className="btn btn-secondary relative cursor-pointer !h-10 !px-3.5 text-caption">
            날짜 변경
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer"
              aria-label="판매일 선택"
            />
          </label>
        </section>

        <button
          type="button"
          onClick={openImport}
          disabled={importLoading}
          className="btn btn-secondary w-full mt-3 !h-12 justify-between !px-4"
        >
          <span className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-accent-soft text-accent grid place-items-center">
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" />
              </svg>
            </span>
            {importLoading ? '불러오는 중…' : '어제 상품 불러오기'}
          </span>
          <span className="text-caption text-text-3 font-medium">최근 판매일 → {shortDate(date)}</span>
        </button>

        {tableMissing && (
          <div className="mt-4 rounded-2xl bg-danger-soft text-danger p-4 text-caption leading-5">
            <b>product_templates 테이블이 아직 없어요.</b>
            <br />
            Supabase SQL Editor에서 <code className="font-mono">supabase/migrations/20261209010000_product_templates.sql</code>을 실행하면
            라이브러리를 쓸 수 있어요. (어제 상품 불러오기와 판매 상품 탭은 지금도 동작해요)
          </div>
        )}

        {/* 탭 */}
        <div className="mt-5 grid grid-cols-2 p-1 rounded-xl bg-fill" role="tablist">
          {(
            [
              ['library', `라이브러리 ${templates.length}`],
              ['sale', `판매 상품 ${products.length}`],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`h-10 rounded-lg text-body font-semibold transition-colors ${
                tab === k ? 'bg-surface text-text shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-text-3'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="mt-4 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-20 rounded-2xl" />
            ))}
          </div>
        ) : tab === 'library' ? (
          <section className="mt-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <SearchIcon className="w-5 h-5 text-text-4 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  className="field !min-h-11 !py-2.5 !pl-11"
                  placeholder="상품 검색"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <button type="button" onClick={openNewTemplate} className="btn btn-secondary !h-11 shrink-0" disabled={tableMissing}>
                <PlusIcon className="w-4 h-4" /> 새 상품
              </button>
            </div>

            <div className="card p-4 mt-3">
              <PublishControl value={publish} onChange={setPublish} saleDate={date} label="등록할 상품의 공개 시간" />
            </div>

            {filtered.length === 0 ? (
              <div className="mt-10 text-center">
                <p className="text-body text-text-2 font-semibold">
                  {templates.length === 0 ? '라이브러리가 비어 있어요' : '검색 결과가 없어요'}
                </p>
                <p className="mt-1 text-caption text-text-3">
                  자주 파는 상품을 저장해 두면 매일 몇 번의 탭으로 등록할 수 있어요.
                  <br />
                  판매 상품 탭에서 ‘템플릿으로 저장’도 할 수 있어요.
                </p>
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {filtered.map((t) => {
                  const sel = picked[t.id]
                  const already = onSale.has(t.name.trim())
                  return (
                    <li key={t.id} className={`card overflow-hidden transition-shadow ${sel ? '!shadow-[0_0_0_2px_var(--accent)]' : ''}`}>
                      <div className="flex items-center gap-3 p-3">
                        <button
                          type="button"
                          onClick={() => togglePick(t)}
                          aria-pressed={!!sel}
                          aria-label={`${t.name} 선택`}
                          className="flex items-center gap-3 flex-1 min-w-0 text-left"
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
                            <span className="block text-caption text-text-3 truncate">
                              {t.default_price != null ? won(t.default_price) : '가격 미정'}
                              {t.description ? ` · ${t.description}` : ''}
                            </span>
                            {already && <span className="inline-block mt-1 text-micro font-semibold text-accent">이 날짜에 이미 판매 중</span>}
                          </span>
                        </button>
                        <button type="button" onClick={() => openEditTemplate(t)} className="text-caption font-semibold text-text-3 px-2 h-10 rounded-lg hover:bg-fill shrink-0">
                          편집
                        </button>
                      </div>
                      {sel && (
                        <div className="grid grid-cols-2 gap-2 px-3 pb-3 fade-up">
                          <label className="block">
                            <span className="text-micro font-semibold text-text-3">가격(원)</span>
                            <input
                              className="field num mt-1 !min-h-11 !py-2"
                              inputMode="numeric"
                              value={sel.price}
                              onChange={(e) => setPick(t.id, 'price', e.target.value)}
                              placeholder="0"
                            />
                          </label>
                          <label className="block">
                            <span className="text-micro font-semibold text-text-3">재고(개)</span>
                            <input
                              className="field num mt-1 !min-h-11 !py-2"
                              inputMode="numeric"
                              value={sel.stock}
                              onChange={(e) => setPick(t.id, 'stock', e.target.value)}
                              placeholder="0"
                            />
                          </label>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        ) : (
          <section className="mt-4">
            {products.length === 0 ? (
              <div className="mt-10 text-center">
                <p className="text-body text-text-2 font-semibold">{shortDate(date)} 판매 상품이 없어요</p>
                <p className="mt-1 text-caption text-text-3">라이브러리에서 고르거나 ‘어제 상품 불러오기’를 눌러 보세요.</p>
              </div>
            ) : (
              <ul className="space-y-2">
                {products.map((p) => {
                  const saved = templateNames.has(p.name.trim())
                  return (
                    <li key={p.id} className="card p-3 flex items-center gap-3">
                      <ProductImage src={p.image_url} alt={p.name} dim={!p.is_active} className="w-14 h-14 rounded-xl shrink-0" iconClassName="w-5 h-5" />
                      <div className="flex-1 min-w-0">
                        <p className={`text-body font-semibold truncate ${p.is_active ? 'text-text' : 'text-text-3'}`}>{p.name}</p>
                        <p className="text-caption text-text-3 num">
                          {won(p.price)} · 재고 {p.stock}개
                        </p>
                        <div className="mt-1.5 flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleActive(p)}
                            className={`h-7 px-2.5 rounded-full text-micro font-semibold ${
                              p.is_active ? 'bg-accent-soft text-accent' : 'bg-fill text-text-3'
                            }`}
                          >
                            {p.is_active ? '판매중' : '숨김'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPubEdit({ product: p, value: publishFromISO(p.publish_at) })}
                            className={`h-7 px-2.5 rounded-full text-micro font-semibold ${
                              isScheduledFuture(p.publish_at)
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-surface shadow-[inset_0_0_0_1px_var(--line)] text-text-2'
                            }`}
                          >
                            {isScheduledFuture(p.publish_at) && p.publish_at
                              ? `예약 ${publishLabel(p.publish_at, p.sale_date)}`
                              : '공개 시간'}
                          </button>
                          <button
                            type="button"
                            onClick={() => saveProductAsTemplate(p)}
                            disabled={saved || busy || tableMissing}
                            className="h-7 px-2.5 rounded-full text-micro font-semibold bg-surface shadow-[inset_0_0_0_1px_var(--line)] text-text-2 disabled:text-text-4 disabled:shadow-none disabled:bg-fill"
                          >
                            {saved ? '라이브러리에 있음' : '템플릿으로 저장'}
                          </button>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="mt-4 text-center text-micro text-text-3">
              자세한 수정·삭제는{' '}
              <a href="/admin/products" className="underline underline-offset-2">
                상품 관리
              </a>
              에서 할 수 있어요.
            </p>
          </section>
        )}
      </div>

      {/* 하단 일괄 등록 바 */}
      {bottomBar && (
        <div className="fixed inset-x-0 bottom-0 z-40 bg-surface/95 backdrop-blur border-t border-line-soft safe-bottom pt-3">
          <div className="container-narrow flex gap-2">
            <button type="button" onClick={() => setPicked({})} className="btn btn-secondary !h-14 shrink-0">
              선택 해제
            </button>
            <button type="button" onClick={registerPicked} disabled={busy || pickInvalid || publishInvalid(publish)} className="btn btn-primary">
              {busy
                ? '등록 중…'
                : pickInvalid
                  ? '가격·재고를 입력하세요'
                  : publishInvalid(publish)
                    ? '공개 시간을 입력하세요'
                    : `${shortDate(date)}에 ${pickedIds.length}개 ${publish.mode === 'scheduled' ? '예약 ' : ''}등록`}
            </button>
          </div>
        </div>
      )}

      {/* 템플릿 추가·편집 시트 */}
      {draft && (
        <Sheet title={draft.id ? '라이브러리 상품 편집' : '라이브러리에 새 상품'} onClose={() => !busy && setDraft(null)}>
          <form onSubmit={saveTemplate} className="space-y-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-20 h-20 rounded-2xl overflow-hidden bg-fill grid place-items-center text-text-3 shrink-0 shadow-[inset_0_0_0_1px_var(--line-soft)]"
                aria-label="사진 선택"
              >
                {draft.image_url ? (
                  <img src={draft.image_url} alt="" className="w-full h-full object-cover" />
                ) : (
                  <ImageIcon className="w-7 h-7" strokeWidth={1.5} />
                )}
              </button>
              <div className="text-caption text-text-3">
                <button type="button" onClick={() => fileRef.current?.click()} className="font-semibold text-accent">
                  {uploading ? '올리는 중…' : draft.image_url ? '사진 바꾸기' : '사진 올리기'}
                </button>
                {draft.image_url && !uploading && (
                  <button type="button" onClick={() => setDraft({ ...draft, image_url: '' })} className="ml-3 font-semibold text-text-3">
                    삭제
                  </button>
                )}
                <p className="mt-1">휴대폰 카메라로 바로 찍어도 돼요</p>
              </div>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={uploadPhoto} />
            </div>
            <div>
              <label className="field-label" htmlFor="t-name">
                상품명
              </label>
              <input
                id="t-name"
                className="field"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="예) 제주 감귤 3kg"
                required
              />
            </div>
            <div>
              <label className="field-label" htmlFor="t-desc">
                설명·단위 (선택)
              </label>
              <input
                id="t-desc"
                className="field"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="예) 1박스 · 당도 12brix"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label" htmlFor="t-price">
                  기본 가격(원)
                </label>
                <input
                  id="t-price"
                  className="field num"
                  inputMode="numeric"
                  value={draft.default_price}
                  onChange={(e) => setDraft({ ...draft, default_price: digits(e.target.value) })}
                  placeholder="0"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="t-stock">
                  기본 재고(개)
                </label>
                <input
                  id="t-stock"
                  className="field num"
                  inputMode="numeric"
                  value={draft.default_stock}
                  onChange={(e) => setDraft({ ...draft, default_stock: digits(e.target.value) })}
                  placeholder="선택"
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy || uploading || !draft.name.trim()}>
              {busy ? '저장 중…' : draft.id ? '저장' : '라이브러리에 추가'}
            </button>
            {draft.id && (
              <button type="button" onClick={deleteTemplate} disabled={busy} className="w-full h-11 text-body font-semibold text-danger">
                라이브러리에서 삭제
              </button>
            )}
          </form>
        </Sheet>
      )}

      {/* 어제 상품 불러오기 시트 */}
      {importSheet && (
        <Sheet
          title={`${shortDate(importSheet.source)} 상품 불러오기`}
          subtitle={`→ ${shortDate(date)}에 등록 · 가격·재고를 확인하세요`}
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
          <div className="mb-3 card p-4">
            <PublishControl value={publish} onChange={setPublish} saleDate={date} label="공개 시간" />
          </div>
          <ul className="space-y-2">
            {importSheet.rows.map((r) => {
              const dup = onSale.has(r.name.trim())
              return (
                <li key={r.key} className={`rounded-2xl p-3 ${r.include ? 'bg-surface shadow-[0_0_0_1px_var(--line)]' : 'bg-fill'}`}>
                  <button
                    type="button"
                    onClick={() => setImportRow(r.key, { include: !r.include })}
                    aria-pressed={r.include}
                    className="flex items-center gap-3 w-full text-left"
                  >
                    <span
                      className={`w-6 h-6 rounded-full grid place-items-center shrink-0 ${
                        r.include ? 'bg-accent text-white' : 'shadow-[inset_0_0_0_1.5px_var(--line)] text-transparent'
                      }`}
                    >
                      <CheckIcon className="w-4 h-4" strokeWidth={2.5} />
                    </span>
                    <ProductImage src={r.image_url} alt={r.name} className="w-11 h-11 rounded-lg shrink-0" iconClassName="w-4 h-4" dim={!r.include} />
                    <span className="min-w-0">
                      <span className={`block text-body font-semibold truncate ${r.include ? 'text-text' : 'text-text-3'}`}>{r.name}</span>
                      {dup && <span className="block text-micro font-semibold text-accent">이미 이 날짜에 있음</span>}
                    </span>
                  </button>
                  {r.include && (
                    <div className="grid grid-cols-2 gap-2 mt-2.5">
                      <label className="block">
                        <span className="text-micro font-semibold text-text-3">가격(원)</span>
                        <input
                          className="field num mt-1 !min-h-11 !py-2"
                          inputMode="numeric"
                          value={r.price}
                          onChange={(e) => setImportRow(r.key, { price: digits(e.target.value) })}
                        />
                      </label>
                      <label className="block">
                        <span className="text-micro font-semibold text-text-3">재고(개)</span>
                        <input
                          className="field num mt-1 !min-h-11 !py-2"
                          inputMode="numeric"
                          value={r.stock}
                          onChange={(e) => setImportRow(r.key, { stock: digits(e.target.value) })}
                        />
                      </label>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </Sheet>
      )}

      {pubEdit && (
        <Sheet
          title="공개 시간 변경"
          subtitle={pubEdit.product.name}
          onClose={() => !busy && setPubEdit(null)}
          footer={
            <button type="button" className="btn btn-primary" onClick={savePublishEdit} disabled={busy || publishInvalid(pubEdit.value)}>
              {busy ? '저장 중…' : '저장'}
            </button>
          }
        >
          <PublishControl
            value={pubEdit.value}
            onChange={(v) => setPubEdit({ ...pubEdit, value: v })}
            saleDate={pubEdit.product.sale_date || date}
          />
        </Sheet>
      )}

      <Toast toast={toast} visible={visible} below={bottomBar} />
    </main>
  )
}

function Sheet({
  title,
  subtitle,
  onClose,
  footer,
  children,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="absolute inset-0 bg-black/40" onClick={onClose} aria-label="닫기" />
      <div className="relative w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-bg rounded-t-3xl sm:rounded-3xl fade-up">
        <div className="flex items-start gap-2 px-5 pt-5 pb-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-title font-bold text-text">{title}</h2>
            {subtitle && <p className="mt-0.5 text-caption text-text-3">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="icon-btn -mr-2 -mt-1" aria-label="닫기">
            <CloseIcon className="w-6 h-6" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="px-5 pt-3 safe-bottom border-t border-line-soft bg-surface sm:rounded-b-3xl">{footer}</div>}
      </div>
    </div>
  )
}
