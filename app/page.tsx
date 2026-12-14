'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import type { Product, Review, UpcomingProduct } from '@/types'
import { BrandLockup, Sprout } from '@/components/Brand'
import { ProductImage } from '@/components/ProductImage'
import { ProductSheet } from '@/components/ProductSheet'
import { ReviewCard } from '@/components/ReviewCard'
import { EmptyState } from '@/components/EmptyState'
import { IntroSplash } from '@/components/IntroSplash'
import { Toast, useToast } from '@/components/Toast'
import { BottomBar } from '@/components/BottomBar'
import { BagIcon, PlusIcon, CheckIcon, ReceiptIcon, ChevronRightIcon, ChatIcon, ClockIcon } from '@/components/Icons'
import { LOW_STOCK, opensLabel } from '@/lib/product-info'
import { CATEGORY_LABEL, CATEGORY_ORDER, displayName, inferCategory, specLine, type ProductCategory } from '@/lib/brand'

type CartItem = { id: string; name: string; price: number; image_url: string | null; stock: number; quantity: number }
/** public_recent_products: 지난 판매 상품 (빈 홈 미리보기용) */
type RecentProduct = {
  id: string
  name: string
  price: number
  image_url: string | null
  weight: string | null
  composition: string | null
  sale_date: string
}
type Filter = 'all' | ProductCategory

function readCart(): CartItem[] {
  try {
    return JSON.parse(localStorage.getItem('cart') || '[]')
  } catch {
    return []
  }
}

function ReviewMeta({ count }: { count?: number }) {
  if (!count) return null
  return (
    <span className="inline-flex items-center gap-[3px]">
      <ChatIcon className="w-[13px] h-[13px]" strokeWidth={1.9} />
      후기 <span className="num">{count.toLocaleString()}</span>
    </span>
  )
}

/** 가격: 숫자는 크게, 원은 작게 */
function Price({ value, muted = false, className = '' }: { value: number; muted?: boolean; className?: string }) {
  return (
    <p className={`text-[19px] leading-6 font-bold tracking-[-0.03em] num ${muted ? 'text-text-4' : 'text-text'} ${className}`}>
      {value.toLocaleString()}
      <small className="ml-px text-[14px] font-semibold">원</small>
    </p>
  )
}

/* 히어로 칩 아이콘 (13px, 1.9) */
function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-[13px] h-[13px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3.6" />
      <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M18 6l-1.4 1.4M7.4 16.6L6 18" />
    </svg>
  )
}
function ShopIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-[13px] h-[13px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9" />
      <path d="M3 10l1.6-5.2A1 1 0 0 1 5.6 4h12.8a1 1 0 0 1 1 .8L21 10" />
      <path d="M3 10h18M9.5 20v-5h5v5" />
    </svg>
  )
}
function PayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-[13px] h-[13px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
      <path d="M3 10h18M7 15h3" />
    </svg>
  )
}
function RefreshIcon({ spin = false }: { spin?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-[18px] h-[18px] ${spin ? 'animate-spin' : ''}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" />
      <path d="M20 20v-4h-4" />
    </svg>
  )
}

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>([])
  const [upcoming, setUpcoming] = useState<UpcomingProduct[]>([])
  const [recent, setRecent] = useState<RecentProduct[]>([])
  const [reviews, setReviews] = useState<Review[]>([])
  const [reviewTotal, setReviewTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [cartItems, setCartItems] = useState<CartItem[]>([])
  const [dateParts, setDateParts] = useState<{ md: string; wd: string }>({ md: '', wd: '' })
  const [now, setNow] = useState<Date | null>(null)
  const [selected, setSelected] = useState<Product | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const { toast, visible, showToast } = useToast()
  const loadRef = useRef<(initial: boolean) => Promise<number>>(async () => 0)

  // 오늘 날짜·현재 시각 (브라우저에서만 계산, 한국 시간 기준)
  useEffect(() => {
    const tick = () => {
      const d = new Date()
      setNow(d)
      setDateParts({
        md: d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }),
        wd: d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'long' }),
      })
    }
    tick()
    const t = setInterval(tick, 60000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let alive = true

    // 날짜(한국 시간 오늘)와 공개 시각 판단은 매 요청마다 DB 시계로 합니다.
    // 그래서 새로 올린 상품이 바로 보이고, 예약 상품은 시각이 되면 재배포 없이 저절로 나타나요.
    // 돌려주는 값: 지금 보이는 상품 수(판매 + 오픈 예정)
    async function load(initial: boolean) {
      const supabase = createClient()
      const [p, u] = await Promise.all([supabase.rpc('public_products'), supabase.rpc('public_upcoming_products')])
      if (!alive) return 0
      let count = 0
      if (p.error) {
        if (initial) setError(p.error.message || '상품을 불러오지 못했습니다')
      } else {
        setError('')
        const list = (p.data as Product[]) || []
        setProducts(list)
        count += list.length
      }
      if (!u.error) {
        const list = (u.data as UpcomingProduct[]) || []
        setUpcoming(list)
        count += list.length
      }
      if (initial) setLoading(false)
      return count
    }
    loadRef.current = load

    // 빈 홈의 "지난 인기 구성"과 후기 (실제 DB 데이터만 써요)
    async function loadExtras() {
      const supabase = createClient()
      const [r, s, rp] = await Promise.all([
        supabase.rpc('public_reviews', { p_limit: 10 }),
        supabase.rpc('public_review_summary'),
        supabase.rpc('public_recent_products', { p_limit: 4 }),
      ])
      if (!alive) return
      if (!r.error) setReviews((r.data as Review[]) || [])
      if (!s.error && s.data) setReviewTotal(Number((s.data as { total: number }).total) || 0)
      if (!rp.error) setRecent((rp.data as RecentProduct[]) || [])
    }

    load(true)
    loadExtras()
    Promise.resolve().then(() => setCartItems(readCart()))

    // 열어 둔 화면도 30초마다, 그리고 다시 볼 때 새로고침 (예약 시각에 맞춰 상품이 나타나도록)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load(false)
    }, 30000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        load(false)
        setCartItems(readCart())
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    const count = await loadRef.current(false)
    setRefreshing(false)
    if (count === 0) showToast('아직 준비 중이에요. 조금만 기다려 주세요')
  }

  function addToCart(product: Product, qty = 1) {
    const cart = readCart()
    const existing = cart.find((item) => item.id === product.id)
    const have = existing?.quantity ?? 0
    const add = Math.min(qty, Math.max(0, product.stock - have))
    if (add <= 0) {
      showToast('남은 수량만큼 이미 담았어요', 'error')
      return false
    }
    if (existing) {
      existing.quantity += add
      existing.stock = product.stock
    } else {
      cart.push({ id: product.id, name: product.name, price: product.price, image_url: product.image_url, stock: product.stock, quantity: add })
    }
    localStorage.setItem('cart', JSON.stringify(cart))
    setCartItems(cart)
    showToast('장바구니에 담았어요')
    return true
  }

  const closeSheet = useCallback(() => setSelected(null), [])

  const cartCount = cartItems.length
  const cartTotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const qtyById: Record<string, number> = Object.fromEntries(cartItems.map((item) => [item.id, item.quantity]))

  // 카테고리는 상품명·설명으로 추정해요 (DB에 카테고리 칸이 없어서)
  const catById = useMemo(() => {
    const m: Record<string, ProductCategory> = {}
    for (const p of products) m[p.id] = inferCategory(p.name, p.description)
    for (const u of upcoming) m[u.id] = inferCategory(u.name)
    return m
  }, [products, upcoming])
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: products.length + upcoming.length, fruit: 0, veg: 0, side: 0, etc: 0 }
    for (const id of Object.keys(catById)) c[catById[id]]++
    return c
  }, [catById, products.length, upcoming.length])
  const chips = CATEGORY_ORDER.filter((c) => c.key !== 'etc' || counts.etc > 0)
  const shownProducts = filter === 'all' ? products : products.filter((p) => catById[p.id] === filter)
  const shownUpcoming = filter === 'all' ? upcoming : upcoming.filter((u) => catById[u.id] === filter)
  const isEmpty = !loading && !error && products.length === 0 && upcoming.length === 0
  const voices = reviews.slice(0, 2)

  return (
    <div className="min-h-screen bg-bg">
      <IntroSplash />

      {/* 헤더 */}
      <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-line-soft">
        <div className="container-page h-14 flex items-center justify-between">
          <Link href="/" aria-label="프레시팜 홈">
            <BrandLockup />
          </Link>
          <nav className="flex items-center -mr-2.5">
            <a href="/order-lookup" aria-label="주문 내역 조회" className="icon-btn">
              <ReceiptIcon className="w-6 h-6" />
            </a>
            <a href="/cart" aria-label={`장바구니 ${cartCount}개`} className="icon-btn relative">
              <BagIcon className="w-6 h-6" />
              {cartCount > 0 && (
                <span className="absolute top-1.5 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-accent text-white text-[11px] leading-[18px] font-semibold text-center num">
                  {cartCount}
                </span>
              )}
            </a>
          </nav>
        </div>
      </header>

      <div className="ff-rise">
        {isEmpty ? (
          /* ───────── 빈 홈: 준비 중 + 지난 인기 구성 + 고객 한 줄 후기 ───────── */
          <main className="container-narrow pt-7 pb-16">
            <section>
              <p className="h-[18px] text-caption font-medium text-text-3 num">
                {dateParts.md} {dateParts.wd}
              </p>
              <h1 className="mt-1 text-display font-bold tracking-[-0.03em]">오늘의 상품</h1>
            </section>

            <section className="mt-5 relative overflow-hidden bg-surface rounded-[20px] shadow-[0_0_0_1px_var(--line-soft)] px-6 pt-7 pb-6 text-center">
              <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-[var(--mint)] text-micro font-semibold text-accent">
                <i className="w-1.5 h-1.5 rounded-full bg-accent shadow-[0_0_0_3px_rgba(31,92,63,0.16)]" aria-hidden="true" />
                준비 중
              </span>
              <div className="relative w-[132px] h-[132px] mx-auto mt-2 grid place-items-center" aria-hidden="true">
                <span className="absolute inset-0 rounded-full border-[1.5px] border-dashed border-[var(--mono2)] opacity-70" />
                <span className="absolute inset-3 rounded-full bg-[var(--mint)]" />
                <Sprout size={56} color="#1F5C3F" leafColor="#9EB5A7" strokeWidth={1.5} className="relative" />
              </div>
              <h2 className="mt-[18px] text-[21px] leading-[29px] font-bold tracking-[-0.04em]">
                오늘의 신선 상품을
                <br />
                준비하고 있어요
              </h2>
              <p className="mt-1.5 text-[14px] leading-[21px] text-text-3">상품이 올라오면 이곳에서 바로 주문할 수 있어요</p>
              <span className="mt-4 inline-flex items-center gap-1.5 h-[34px] px-3.5 rounded-full bg-bg shadow-[inset_0_0_0_1px_var(--line)] text-caption font-semibold text-text-2">
                <ClockIcon className="w-[15px] h-[15px] text-accent" strokeWidth={1.9} />
                매일 아침 새 상품이 열려요
              </span>
              <div className="mt-5">
                <button
                  type="button"
                  onClick={refresh}
                  disabled={refreshing}
                  className="btn h-12 px-[22px] rounded-[12px] bg-accent text-white text-[15px] hover:bg-accent-hover active:bg-accent-press disabled:opacity-80"
                >
                  <RefreshIcon spin={refreshing} />
                  {refreshing ? '확인하는 중…' : '새로고침'}
                </button>
              </div>
            </section>

            {recent.length > 0 && (
              <section className="mt-9" aria-labelledby="home-past">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="ff-kicker">PREVIOUSLY LOVED</p>
                    <h2 id="home-past" className="mt-1 text-title font-bold tracking-[-0.03em]">
                      이런 상품을 만나요
                    </h2>
                  </div>
                  <p className="text-caption text-text-3">지난 인기 구성</p>
                </div>
                <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-7">
                  {recent.map((r) => {
                    const cat = inferCategory(r.name)
                    const spec = specLine(r.weight, r.composition)
                    return (
                      <li key={r.id} aria-label={`지난 판매 상품 ${displayName(r.name)}`}>
                        <div className="relative">
                          <div className="opacity-[0.62] grayscale-[0.55]">
                            <ProductImage
                              src={r.image_url}
                              alt={displayName(r.name)}
                              name={r.name}
                              category={cat}
                              variant="card"
                              corner={false}
                              className="w-full aspect-square rounded-[12px]"
                            />
                          </div>
                          <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-white/95 text-micro font-semibold text-text-3 shadow-[inset_0_0_0_1px_var(--line)] pointer-events-none">
                            <ClockIcon className="w-3 h-3" strokeWidth={2} />
                            지난 인기 구성
                          </span>
                        </div>
                        <div className="mt-3 px-0.5">
                          {cat !== 'etc' && <p className="text-[11px] leading-[14px] font-semibold tracking-[0.06em] text-text-3">{CATEGORY_LABEL[cat].short}</p>}
                          <h3 className="mt-[3px] text-[15px] leading-[21px] font-semibold tracking-[-0.025em] text-text-3 line-clamp-2">{displayName(r.name)}</h3>
                          {spec && <p className="mt-px text-caption text-text-4">{spec}</p>}
                          <p className="mt-2 text-[19px] leading-6 font-bold tracking-[-0.03em] num text-text-3">
                            {r.price.toLocaleString()}
                            <small className="ml-px text-[14px] font-semibold">원</small>
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            {voices.length > 0 && (
              <section className="mt-10" aria-labelledby="home-voices">
                <p className="ff-kicker">VOICES</p>
                <h2 id="home-voices" className="mt-1 text-title font-bold tracking-[-0.03em]">
                  고객 한 줄 후기
                </h2>
                <div className="mt-4 space-y-3">
                  {voices.map((v) => (
                    <figure key={v.id} className="bg-surface rounded-[16px] shadow-[0_0_0_1px_var(--line-soft)] px-[18px] pt-[18px] pb-4">
                      <span className="block h-8 text-[38px] leading-[44px] font-bold text-accent opacity-90" aria-hidden="true">
                        &ldquo;
                      </span>
                      <blockquote className="text-[15px] leading-[23px] tracking-[-0.025em] text-text line-clamp-3 whitespace-pre-line">{v.body}</blockquote>
                      <figcaption className="mt-3 flex items-center gap-2 text-micro text-text-3 min-w-0">
                        <span className="w-5 h-5 rounded-full bg-[var(--mint)] grid place-items-center flex-none" aria-hidden="true">
                          <Sprout size={12} color="#1F5C3F" strokeWidth={1.8} />
                        </span>
                        <span className="truncate">
                          <b className="font-semibold text-text-2">{v.author_name}님</b>
                          {v.product_name ? ` · ${v.product_name}` : ''}
                        </span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
                {reviewTotal > voices.length && (
                  <a href="/reviews" className="mt-3 inline-flex items-center gap-0.5 text-caption font-semibold text-text-2">
                    후기 <span className="num">{reviewTotal.toLocaleString()}</span>개 모두 보기 <ChevronRightIcon className="w-4 h-4" />
                  </a>
                )}
              </section>
            )}
          </main>
        ) : (
          <>
            {/* ───────── 브랜드 히어로 ───────── */}
            <section className="relative overflow-hidden bg-[var(--mint)] border-b border-[var(--sage-2)]">
              <span className="absolute -right-[46px] -bottom-[44px] opacity-[0.16] pointer-events-none md:right-[8%]" aria-hidden="true">
                <Sprout size={250} color="#1F5C3F" strokeWidth={1.5} />
              </span>
              <div className="container-page relative pt-[26px] pb-[22px] md:pt-10 md:pb-9">
                <p className="ff-eyebrow">DAILY FRESH PICKUP</p>
                <h1 className="mt-3.5 text-[28px] leading-[38px] md:text-[34px] md:leading-[46px] font-bold tracking-[-0.045em]">
                  매일 아침 새로 들어오는
                  <br />
                  <em className="not-italic text-accent">오늘의 신선함</em>
                </h1>
                <p className="mt-2.5 text-[14px] leading-[21px] text-text-2">그날 들어온 신선 식품만 골라, 당일 픽업으로 만나요.</p>
                <ul className="mt-[18px] flex flex-wrap gap-1.5" aria-label="이용 안내">
                  {[
                    { icon: <SunIcon />, label: '매일 아침 입고' },
                    { icon: <ShopIcon />, label: '당일 픽업' },
                    { icon: <PayIcon />, label: '현장 결제' },
                  ].map((c) => (
                    <li
                      key={c.label}
                      className="inline-flex items-center gap-[5px] h-[26px] pl-2 pr-2.5 rounded-full bg-white/80 shadow-[inset_0_0_0_1px_var(--sage-2)] text-micro font-semibold text-text-2 whitespace-nowrap [&>svg]:text-accent"
                    >
                      {c.icon}
                      {c.label}
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <main className="container-page pt-[26px] pb-16">
              {/* 섹션 머리말 */}
              <div className="flex items-end justify-between">
                <div>
                  <p className="ff-kicker">TODAY&apos;S PICK</p>
                  <h2 className="mt-1 text-[22px] leading-7 font-bold tracking-[-0.035em]">오늘의 상품</h2>
                </div>
                <p className="text-caption text-text-3 font-medium text-right">
                  <b className="font-semibold text-text num">{dateParts.md}</b> {dateParts.wd}
                  {!loading && !error && (
                    <>
                      <br />
                      <span className="num">{products.length}</span>개 상품
                    </>
                  )}
                </p>
              </div>

              {/* 카테고리 칩 */}
              {!loading && !error && (
                <div className="mt-4 -mx-5 px-5 md:mx-0 md:px-0 flex gap-2 overflow-x-auto no-scrollbar" role="tablist" aria-label="카테고리">
                  {[{ key: 'all' as Filter, label: '전체' }, ...chips].map((c) => {
                    const on = filter === c.key
                    return (
                      <button
                        key={c.key}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => setFilter(c.key)}
                        className={`flex-none h-9 px-3.5 rounded-full text-caption font-semibold inline-flex items-center gap-1 transition-colors ${
                          on ? 'bg-dark text-white' : 'bg-surface text-text-2 shadow-[inset_0_0_0_1px_var(--line)] hover:bg-fill'
                        }`}
                      >
                        {c.label}
                        <span className={`num ${on ? 'text-white/70' : 'text-text-4'}`}>{counts[c.key]}</span>
                      </button>
                    )
                  })}
                </div>
              )}

              <div className="mt-5">
                {loading ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-8 md:gap-x-5">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i}>
                        <div className="aspect-square rounded-[12px] skeleton" />
                        <div className="mt-3 h-3 w-1/4 rounded skeleton" />
                        <div className="mt-2 h-4 w-3/4 rounded skeleton" />
                        <div className="mt-2 h-5 w-1/2 rounded skeleton" />
                      </div>
                    ))}
                  </div>
                ) : error ? (
                  <div className="card p-8 text-center">
                    <p className="text-headline font-semibold">상품을 불러오지 못했습니다</p>
                    <p className="mt-1 text-caption text-text-3">{error}</p>
                  </div>
                ) : shownProducts.length === 0 && shownUpcoming.length === 0 ? (
                  <EmptyState
                    kind="search"
                    title="해당하는 상품이 없어요"
                    description="다른 카테고리나 오늘의 추천 상품을 확인해 보세요"
                    action={{ label: '전체 상품 보기', onClick: () => setFilter('all') }}
                    className="max-w-[36rem] mx-auto"
                  />
                ) : (
                  <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-7 md:gap-x-5 md:gap-y-10">
                    {shownProducts.map((product, i) => {
                      const isSoldOut = product.stock <= 0
                      const isLow = !isSoldOut && product.stock <= LOW_STOCK
                      const inCart = qtyById[product.id] || 0
                      const cat = catById[product.id] ?? 'etc'
                      const name = displayName(product.name)
                      const spec = specLine(product.weight, product.composition)

                      return (
                        <li key={product.id} className="fade-up" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setSelected(product)}
                              className="block w-full rounded-[12px] focus-visible:outline-2 focus-visible:outline-accent"
                              aria-label={`${name} 자세히 보기`}
                            >
                              <ProductImage
                                src={product.image_url}
                                alt={name}
                                name={product.name}
                                category={cat}
                                variant="card"
                                corner={!isSoldOut && !product.today_only}
                                dim={isSoldOut}
                                className="w-full aspect-square rounded-[12px]"
                              />
                            </button>
                            {isSoldOut ? (
                              <span className="absolute left-2.5 top-2.5 h-6 px-2.5 rounded-full bg-surface/95 text-micro leading-6 font-semibold text-text-2 pointer-events-none">
                                완판
                              </span>
                            ) : (
                              product.today_only && (
                                <span className="absolute left-2.5 top-2.5 h-6 px-2.5 rounded-full bg-accent text-micro leading-6 font-semibold text-white pointer-events-none">
                                  오늘만
                                </span>
                              )
                            )}
                            {!isSoldOut && (
                              <button
                                onClick={() => addToCart(product)}
                                aria-label={inCart > 0 ? `${name} 장바구니에 ${inCart}개 담김, 하나 더 담기` : `${name} 장바구니에 담기`}
                                className={`btn absolute right-2.5 bottom-2.5 h-10 rounded-full shadow-[0_2px_8px_rgba(25,31,40,0.16)] ${
                                  inCart > 0
                                    ? 'min-w-10 px-3 bg-accent text-white hover:bg-accent-hover text-caption num'
                                    : 'w-10 bg-surface text-text hover:bg-fill'
                                }`}
                              >
                                {inCart > 0 ? (
                                  <>
                                    <CheckIcon className="w-4 h-4 -ml-0.5" strokeWidth={2.25} />
                                    {inCart}
                                  </>
                                ) : (
                                  <PlusIcon className="w-5 h-5" strokeWidth={2} />
                                )}
                              </button>
                            )}
                          </div>

                          <button type="button" onClick={() => setSelected(product)} className="mt-3 px-0.5 block w-full text-left">
                            {cat !== 'etc' && (
                              <p className={`text-[11px] leading-[14px] font-semibold tracking-[0.06em] ${isSoldOut ? 'text-text-4' : 'text-accent'}`}>
                                {CATEGORY_LABEL[cat].short}
                              </p>
                            )}
                            <h3
                              className={`${cat !== 'etc' ? 'mt-[3px]' : ''} text-[15px] leading-[21px] font-semibold line-clamp-2 tracking-[-0.025em] ${
                                isSoldOut ? 'text-text-4' : 'text-text'
                              }`}
                            >
                              {name}
                            </h3>
                            {spec && <p className="mt-px text-caption text-text-3 truncate">{spec}</p>}
                            <Price value={product.price} muted={isSoldOut} className="mt-2" />
                            {!isSoldOut && (isLow || !!product.review_count) && (
                              <p className="mt-1 text-caption text-text-3 flex items-center gap-1.5 whitespace-nowrap">
                                {isLow && <span className="text-danger font-medium num">{product.stock}개 남았어요</span>}
                                {isLow && !!product.review_count && <span className="text-text-4">·</span>}
                                <ReviewMeta count={product.review_count} />
                              </p>
                            )}
                          </button>
                        </li>
                      )
                    })}

                    {/* 오픈 예정: 주문 불가 카드 */}
                    {shownUpcoming.map((u, i) => {
                      const label = now ? opensLabel(u.opens_at, now) : null
                      const cat = catById[u.id] ?? 'etc'
                      const name = displayName(u.name)
                      return (
                        <li
                          key={u.id}
                          className="fade-up"
                          style={{ animationDelay: `${Math.min(shownProducts.length + i, 8) * 30}ms` }}
                          aria-label={`${name} 오픈 예정${label ? `, ${label.line}` : ''}`}
                        >
                          <div className="relative">
                            <ProductImage
                              src={u.image_url}
                              alt={name}
                              name={u.name}
                              category={cat}
                              variant="card"
                              corner={false}
                              className="w-full aspect-square rounded-[12px] opacity-60"
                            />
                            <span className="absolute left-2.5 top-2.5 h-6 px-2.5 rounded-full bg-surface/95 text-micro leading-6 font-semibold text-text-2 inline-flex items-center gap-1">
                              <ClockIcon className="w-3 h-3" strokeWidth={2} />
                              {label ? label.badge : '오픈 예정'}
                            </span>
                          </div>
                          <div className="mt-3 px-0.5">
                            {cat !== 'etc' && <p className="text-[11px] leading-[14px] font-semibold tracking-[0.06em] text-text-3">{CATEGORY_LABEL[cat].short}</p>}
                            <h3 className={`${cat !== 'etc' ? 'mt-[3px]' : ''} text-[15px] leading-[21px] font-semibold text-text-2 line-clamp-2 tracking-[-0.025em]`}>{name}</h3>
                            <Price value={u.price} className="mt-2" />
                            <p className="mt-1 text-caption text-text-3 num">{label ? label.line : '오픈 예정'}</p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              {/* 고객 후기 */}
              {reviews.length > 0 && (
                <section className="mt-12 -mx-5 md:-mx-8" aria-labelledby="home-reviews">
                  <div className="px-5 md:px-8 flex items-baseline justify-between">
                    <h2 id="home-reviews" className="text-title font-bold tracking-[-0.02em]">
                      고객 후기 <span className="ml-1 text-headline font-semibold text-text-3 num">{reviewTotal.toLocaleString()}</span>
                    </h2>
                    <a href="/reviews" className="inline-flex items-center gap-0.5 text-caption font-semibold text-text-2">
                      전체보기 <ChevronRightIcon className="w-4 h-4" />
                    </a>
                  </div>
                  <p className="px-5 md:px-8 mt-0.5 text-caption text-text-3">카카오톡 오픈채팅 후기 중 직접 골라 올려요</p>
                  <div className="mt-4 px-5 md:px-8 flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1">
                    {reviews.map((r) => (
                      <ReviewCard key={r.id} review={r} className="flex-none w-[224px] snap-start" />
                    ))}
                  </div>
                </section>
              )}
            </main>
          </>
        )}
      </div>

      <footer className="border-t border-line-soft bg-surface">
        <div className={`container-page py-10 ${cartCount > 0 ? 'pb-36' : ''}`}>
          <BrandLockup />
          <p className="mt-3 text-caption text-text-3">매일 아침 입고 · 당일 픽업 · 현장 결제</p>
          <div className="mt-4 flex gap-4">
            <a href="/order-lookup" className="inline-flex items-center gap-1 text-caption font-semibold text-text-2 hover:text-text transition-colors">
              주문 내역 조회 <ChevronRightIcon className="w-4 h-4" />
            </a>
            <a href="/reviews" className="inline-flex items-center gap-1 text-caption font-semibold text-text-2 hover:text-text transition-colors">
              고객 후기 <ChevronRightIcon className="w-4 h-4" />
            </a>
          </div>
        </div>
      </footer>

      {/* 하단 장바구니 바 */}
      {cartCount > 0 && !selected && (
        <BottomBar>
          <a
            href="/cart"
            className="btn w-full h-14 px-5 rounded-[14px] bg-dark text-white justify-between shadow-[var(--shadow-float)] hover:bg-[#252c37]"
          >
            <span className="flex items-center gap-2.5">
              <span className="min-w-6 h-6 px-1.5 rounded-full bg-white text-dark text-caption leading-6 font-bold text-center num">
                {cartCount}
              </span>
              <span className="text-body font-semibold">장바구니 보기</span>
            </span>
            <span className="text-headline font-bold num">{cartTotal.toLocaleString()}원</span>
          </a>
        </BottomBar>
      )}

      {selected && (
        <ProductSheet
          product={selected}
          inCart={qtyById[selected.id] || 0}
          onClose={closeSheet}
          onAdd={(q) => {
            if (addToCart(selected, q)) setSelected(null)
          }}
        />
      )}
      <Toast toast={toast} visible={visible} below={cartCount > 0 && !selected} />
    </div>
  )
}
