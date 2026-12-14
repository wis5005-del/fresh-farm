'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import type { Product, UpcomingProduct } from '@/types'
import { BrandLockup, Sprout } from '@/components/Brand'
import { ProductImage } from '@/components/ProductImage'
import { ProductSheet } from '@/components/ProductSheet'
import { PickupSwitchSheet } from '@/components/PickupSwitchSheet'
import { IntroSplash } from '@/components/IntroSplash'
import { Toast, useToast } from '@/components/Toast'
import { BottomBar } from '@/components/BottomBar'
import { BagIcon, PlusIcon, CheckIcon, ReceiptIcon, ChevronRightIcon, ClockIcon, StoreIcon } from '@/components/Icons'
import { LOW_STOCK, opensLabel } from '@/lib/product-info'
import { CATEGORY_LABEL, displayName, inferCategory, specLine, type ProductCategory } from '@/lib/brand'
import { todayKST } from '@/lib/kst'
import {
  cartPickupDate,
  dayOfMonth,
  isISODay,
  mdKo,
  mdKoLong,
  mdSlash,
  mdSlashW,
  pickupRange,
  readCart,
  weekdayEn,
  weekdayLong,
  weekdayShort,
  writeCart,
  type CartItem,
} from '@/lib/pickup'

/** public_sale_date_counts: 날짜별 주문 가능한 상품 수 */
type DayCount = { sale_date: string; product_count: number }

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


/** 날짜 탭 하나: 요일(오늘)·날짜·상품 수. 상품 없는 날은 흐리게 "준비 중" */
function DateTab({ date, isToday, count, selected, onSelect }: { date: string; isToday: boolean; count: number; selected: boolean; onSelect: () => void }) {
  const empty = count === 0
  const tone = selected
    ? 'bg-accent text-white shadow-[0_6px_16px_rgba(31,92,63,0.22)]'
    : empty
      ? 'bg-fill text-text-4'
      : 'bg-surface text-text shadow-[inset_0_0_0_1px_var(--line)] hover:bg-[var(--mint)]'
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={`${isToday ? '오늘 ' : ''}${mdKo(date)} ${weekdayLong(date)}, ${empty ? '준비 중' : `상품 ${count}개`}`}
      onClick={onSelect}
      className={`h-[76px] rounded-[16px] flex flex-col items-center justify-center transition-colors ${tone}`}
    >
      <span className={`text-[12px] leading-4 font-semibold ${selected ? 'text-white/85' : isToday && !empty ? 'text-accent' : empty ? 'text-text-4' : 'text-text-3'}`}>
        {isToday ? '오늘' : weekdayShort(date)}
      </span>
      <span className="mt-0.5 text-[22px] leading-7 font-bold tracking-[-0.03em] num">{dayOfMonth(date)}</span>
      <span className={`mt-0.5 text-[11px] leading-[14px] font-medium num inline-flex items-center gap-1 ${selected ? 'text-white/80' : empty ? 'text-text-4' : 'text-text-3'}`}>
        {empty ? (
          '준비 중'
        ) : (
          <>
            <i className={`w-1 h-1 rounded-full ${selected ? 'bg-white/80' : 'bg-accent'}`} aria-hidden="true" />
            {count}개
          </>
        )}
      </span>
    </button>
  )
}

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>([])
  const [days, setDays] = useState<DayCount[]>([])
  const [upcoming, setUpcoming] = useState<UpcomingProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [cartItems, setCartItems] = useState<CartItem[]>([])
  const [now, setNow] = useState<Date | null>(null)
  const [selected, setSelected] = useState<Product | null>(null)
  const [date, setDate] = useState('')
  const [pending, setPending] = useState<{ product: Product; qty: number } | null>(null)
  const { toast, visible, showToast } = useToast()
  const loadRef = useRef<(initial: boolean) => Promise<number>>(async () => 0)
  const pickedRef = useRef(false)

  // 현재 시각 (오픈 예정 문구용, 브라우저에서만)
  useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const t = setInterval(tick, 60000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let alive = true

    // 날짜(한국 시간 오늘~+4일)와 공개 시각 판단은 매 요청마다 DB 시계로 합니다.
    // 돌려주는 값: 지금 보이는 상품 수(판매 + 오픈 예정)
    async function load(initial: boolean) {
      const supabase = createClient()
      const [p, c, u] = await Promise.all([
        supabase.rpc('public_products_range'),
        supabase.rpc('public_sale_date_counts'),
        supabase.rpc('public_upcoming_products'),
      ])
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
      const dayRows: DayCount[] = !c.error && Array.isArray(c.data) && c.data.length > 0
        ? (c.data as DayCount[])
        : pickupRange(todayKST()).map((d) => ({ sale_date: d, product_count: ((p.data as Product[]) || []).filter((x) => x.sale_date === d).length }))
      setDays(dayRows)
      if (!u.error) {
        const list = (u.data as UpcomingProduct[]) || []
        setUpcoming(list)
        count += list.length
      }
      if (initial) setLoading(false)
      return count
    }
    loadRef.current = load

    load(true)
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

  const today = days[0]?.sale_date ?? ''
  const dayList = useMemo(() => days.map((d) => d.sale_date), [days])
  const countBy = useMemo(() => Object.fromEntries(days.map((d) => [d.sale_date, d.product_count])) as Record<string, number>, [days])

  // 처음 한 번: ?date= 가 있으면 그 날, 아니면 오늘(오늘 상품이 없으면 가장 가까운 상품 있는 날)
  useEffect(() => {
    if (pickedRef.current || dayList.length === 0) return
    pickedRef.current = true
    const q = new URLSearchParams(window.location.search).get('date')
    const first = days.find((d) => d.product_count > 0)?.sale_date
    const pick = isISODay(q) && dayList.includes(q) ? q : (countBy[dayList[0]] ?? 0) > 0 ? dayList[0] : first ?? dayList[0]
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDate(pick)
  }, [dayList, days, countBy])

  // 날짜가 넘어가서(자정) 고른 날이 범위 밖이 되면 오늘로
  useEffect(() => {
    if (date && dayList.length > 0 && !dayList.includes(date)) {
      setDate(dayList[0])
    }
  }, [date, dayList])

  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    const count = await loadRef.current(false)
    setRefreshing(false)
    if (count === 0) showToast('아직 준비 중이에요. 조금만 기다려 주세요')
  }

  function putInCart(base: CartItem[], product: Product, qty: number, note?: string) {
    const cart = base.map((i) => ({ ...i }))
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
      existing.sale_date = product.sale_date
    } else {
      cart.push({ id: product.id, name: product.name, price: product.price, image_url: product.image_url, stock: product.stock, quantity: add, sale_date: product.sale_date })
    }
    writeCart(cart)
    setCartItems(cart)
    showToast(note ?? '장바구니에 담았어요')
    return true
  }

  /** 담기: 장바구니와 픽업 날짜가 다르면 확인 시트를 띄워요 (한 주문 = 픽업 날짜 하나) */
  function addToCart(product: Product, qty = 1) {
    const cart = readCart()
    // 예전 장바구니(날짜 정보 없음)는 오늘 상품만 담을 수 있던 때라 오늘로 봐요
    const cartDate = cartPickupDate(cart) ?? (cart.length > 0 ? today || todayKST() : null)
    if (cart.length > 0 && product.sale_date && cartDate && cartDate !== product.sale_date) {
      setCartItems(cart)
      setPending({ product, qty })
      return false
    }
    return putInCart(cart, product, qty)
  }

  function switchDate() {
    if (!pending) return
    const { product, qty } = pending
    setPending(null)
    if (putInCart([], product, qty, `픽업 날짜를 ${mdSlashW(product.sale_date || '')}로 바꿨어요`)) setSelected(null)
  }

  const closeSheet = useCallback(() => setSelected(null), [])
  const keepCart = useCallback(() => setPending(null), [])

  const cartCount = cartItems.length
  const cartTotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const cartDate = cartPickupDate(cartItems) ?? (cartCount > 0 ? today : null)
  const qtyById: Record<string, number> = Object.fromEntries(cartItems.map((item) => [item.id, item.quantity]))

  // 카테고리는 상품명·설명으로 추정해요 (DB에 카테고리 칸이 없어서) — 카드 라벨과 사진 폴백에만 써요
  const catById = useMemo(() => {
    const m: Record<string, ProductCategory> = {}
    for (const p of products) m[p.id] = inferCategory(p.name, p.description)
    for (const u of upcoming) m[u.id] = inferCategory(u.name)
    return m
  }, [products, upcoming])

  const isToday = !!date && date === today
  const shownProducts = useMemo(() => products.filter((p) => p.sale_date === date), [products, date])
  const shownUpcoming = useMemo(() => {
    const ids = new Set(products.map((p) => p.id))
    return upcoming.filter((u) => u.sale_date === date && !ids.has(u.id))
  }, [upcoming, products, date])
  const nextWithProducts = days.find((d) => d.product_count > 0 && d.sale_date !== date)?.sale_date ?? null
  const isEmpty = !loading && !error && products.length === 0 && upcoming.filter((u) => dayList.includes(u.sale_date)).length === 0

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
          /* ───────── 빈 홈: 5일 모두 준비 중 ───────── */
          <main className="container-narrow pt-7 pb-16">
            <section>
              <p className="h-[18px] text-caption font-medium text-text-3 num">{today ? mdKoLong(today) : ''}</p>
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
                  <p className="ff-kicker">{!date || isToday ? "TODAY'S PICK" : `${weekdayEn(date)} PICK`}</p>
                  <h2 className="mt-1 text-[22px] leading-7 font-bold tracking-[-0.035em]">{!date || isToday ? '오늘의 상품' : `${mdKo(date)} 상품`}</h2>
                </div>
                {date && (
                  <p className="text-caption text-text-3 font-medium text-right">
                    {isToday ? (
                      <>
                        <b className="font-semibold text-text num">{mdKo(date)}</b> {weekdayLong(date)}
                      </>
                    ) : (
                      <>
                        <b className="font-semibold text-text">{weekdayLong(date)}</b> 픽업
                      </>
                    )}
                    {!loading && !error && (
                      <>
                        <br />
                        <span className="num">{shownProducts.length}</span>개 상품
                      </>
                    )}
                  </p>
                )}
              </div>

              {/* 날짜 탭: 오늘 + 앞으로 4일 */}
              {loading ? (
                <div className="mt-4 grid grid-cols-5 gap-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="h-[76px] rounded-[16px] skeleton" />
                  ))}
                </div>
              ) : (
                !error && (
                  <div className="mt-4 grid grid-cols-5 gap-2 md:max-w-[36rem]" role="tablist" aria-label="픽업 날짜">
                    {dayList.map((d) => (
                      <DateTab key={d} date={d} isToday={d === today} count={countBy[d] ?? 0} selected={d === date} onSelect={() => setDate(d)} />
                    ))}
                  </div>
                )
              )}

              {/* 미리 주문 안내 */}
              {!loading && !error && date && !isToday && shownProducts.length + shownUpcoming.length > 0 && (
                <div className="mt-4 flex items-center gap-3 rounded-[16px] bg-[var(--mint)] px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--sage-2)]">
                  <span className="w-10 h-10 rounded-full bg-surface grid place-items-center flex-none text-accent">
                    <StoreIcon className="w-5 h-5" />
                  </span>
                  <p className="min-w-0">
                    <span className="block text-[15px] leading-[21px] font-semibold tracking-[-0.02em] text-text">{mdKoLong(date)} 픽업 상품이에요</span>
                    <span className="block text-caption text-text-3">미리 주문하면 그날 매장에서 픽업해요</span>
                  </p>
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
                  /* 고른 날짜에 상품이 없어요 */
                  <section className="relative overflow-hidden bg-surface rounded-[20px] shadow-[0_0_0_1px_var(--line-soft)] px-6 pt-7 pb-7 text-center md:max-w-[36rem]">
                    <div className="relative w-[124px] h-[124px] mx-auto grid place-items-center" aria-hidden="true">
                      <span className="absolute inset-0 rounded-full border-[1.5px] border-dashed border-[var(--mono2)] opacity-70" />
                      <span className="absolute inset-3 rounded-full bg-[var(--mint)]" />
                      <Sprout size={52} color="#1F5C3F" leafColor="#9EB5A7" strokeWidth={1.5} className="relative" />
                    </div>
                    <h3 className="mt-[18px] text-[21px] leading-[29px] font-bold tracking-[-0.04em]">
                      {isToday ? '오늘 상품은' : `${mdKo(date)}은`} 아직
                      <br />
                      준비 중이에요
                    </h3>
                    <p className="mt-1.5 text-[14px] leading-[21px] text-text-3">다른 날짜를 확인해 보세요</p>
                    {(() => {
                      const target = isToday ? nextWithProducts : (countBy[today] ?? 0) > 0 ? today : nextWithProducts
                      if (!target) return null
                      return (
                        <button
                          type="button"
                          onClick={() => setDate(target)}
                          className="btn mt-5 h-12 px-[22px] rounded-[12px] bg-accent text-white text-[15px] hover:bg-accent-hover active:bg-accent-press"
                        >
                          {target === today ? '오늘 상품 보기' : `${mdSlashW(target)} 상품 보기`}
                        </button>
                      )
                    })()}
                  </section>
                ) : (
                  <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-7 md:gap-x-5 md:gap-y-10">
                    {shownProducts.map((product, i) => {
                      const isSoldOut = product.stock <= 0
                      const isLow = !isSoldOut && product.stock <= LOW_STOCK
                      const inCart = qtyById[product.id] || 0
                      const cat = catById[product.id] ?? 'etc'
                      const name = displayName(product.name)
                      const spec = specLine(product.weight, product.composition)
                      const future = !isToday && !!product.sale_date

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
                                corner={!isSoldOut && !product.today_only && !future}
                                dim={isSoldOut}
                                className="w-full aspect-square rounded-[12px]"
                              />
                            </button>
                            {isSoldOut ? (
                              <span className="absolute left-2.5 top-2.5 h-6 px-2.5 rounded-full bg-surface/95 text-micro leading-6 font-semibold text-text-2 pointer-events-none">
                                완판
                              </span>
                            ) : future ? (
                              <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-white/95 text-micro leading-6 font-semibold text-accent shadow-[inset_0_0_0_1px_var(--sage-2)] pointer-events-none num">
                                <StoreIcon className="w-3 h-3" />
                                {mdSlash(product.sale_date as string)} 픽업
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
                            {isLow && <p className="mt-1 text-caption text-danger font-medium num whitespace-nowrap">{product.stock}개 남았어요</p>}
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
          </div>
        </div>
      </footer>

      {/* 하단 장바구니 바 */}
      {cartCount > 0 && !selected && !pending && (
        <BottomBar>
          <a
            href="/cart"
            className="btn w-full h-14 px-5 rounded-[14px] bg-dark text-white justify-between shadow-[var(--shadow-float)] hover:bg-[#252c37]"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="min-w-6 h-6 px-1.5 rounded-full bg-white text-dark text-caption leading-6 font-bold text-center num">{cartCount}</span>
              <span className="text-body font-semibold whitespace-nowrap">장바구니 보기</span>
              {cartDate && (
                <span className="h-6 px-2 rounded-full bg-white/15 text-micro leading-6 font-semibold text-white/90 num whitespace-nowrap">{mdSlash(cartDate)} 픽업</span>
              )}
            </span>
            <span className="text-headline font-bold num">{cartTotal.toLocaleString()}원</span>
          </a>
        </BottomBar>
      )}

      {selected && (
        <ProductSheet
          product={selected}
          inCart={qtyById[selected.id] || 0}
          pickupNote={selected.sale_date ? (selected.sale_date === today ? `오늘 ${mdSlashW(selected.sale_date)} 픽업` : `${mdSlashW(selected.sale_date)} 픽업 · 미리 주문`) : undefined}
          onClose={closeSheet}
          onAdd={(q) => {
            if (addToCart(selected, q)) setSelected(null)
          }}
        />
      )}

      {pending && cartDate && pending.product.sale_date && (
        <PickupSwitchSheet
          cart={cartItems}
          cartDate={cartDate}
          next={{ name: pending.product.name, image_url: pending.product.image_url, spec: specLine(pending.product.weight, pending.product.composition) }}
          nextDate={pending.product.sale_date}
          onKeep={keepCart}
          onSwitch={switchDate}
        />
      )}
      <Toast toast={toast} visible={visible} below={cartCount > 0 && !selected && !pending} />
    </div>
  )
}
