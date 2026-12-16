'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import type { Product, UpcomingProduct } from '@/types'
import { IntroSplash } from '@/components/IntroSplash'
import { Toast, useToast } from '@/components/Toast'
import { Sprout } from '@/components/Brand'
import { opensLabel, STORAGE_LABEL, expiryLabel } from '@/lib/product-info'
import { displayName, specLine } from '@/lib/brand'
import { todayKST } from '@/lib/kst'
import { josa } from '@/lib/josa'
import {
  cartPickupDate,
  dayOfMonth,
  isISODay,
  mdKo,
  mdKoW,
  mdSlash,
  mdSlashW,
  pickupRange,
  readCart,
  weekdayShort,
  writeCart,
  type CartItem,
} from '@/lib/pickup'
import {
  LOW_STOCK_BADGE,
  V4_CATEGORIES,
  categoryOf,
  discountPct,
  fetchExtras,
  mdDot,
  pushRecent,
  pushRecentQuery,
  readRecent,
  readRecentQueries,
  unitLine,
  weekdayEn3,
  type ExtraMap,
  type V4Category,
} from '@/lib/v4a'
import {
  IArrow,
  IBack,
  IClock,
  IClose,
  IMinus,
  IPlus,
  ISearch,
  IStore,
  ISwap,
  Photo,
  PriceBlock,
  Sheet,
  StoreHeader,
} from '@/components/v4/ui'

/** public_sale_date_counts: 날짜별 주문 가능한 상품 수 */
type DayCount = { sale_date: string; product_count: number }
type CatFilter = '전체' | V4Category

/* ───────── 날짜 탭 (오늘 + 4일, 방향키로 이동) ───────── */
function DateTabs({ days, today, date, countBy, onSelect, unit = '개' }: { days: string[]; today: string; date: string; countBy: Record<string, number>; onSelect: (d: string) => void; unit?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  function onKey(e: React.KeyboardEvent, i: number) {
    let n = -1
    if (e.key === 'ArrowRight') n = (i + 1) % days.length
    else if (e.key === 'ArrowLeft') n = (i - 1 + days.length) % days.length
    else if (e.key === 'Home') n = 0
    else if (e.key === 'End') n = days.length - 1
    if (n < 0) return
    e.preventDefault()
    onSelect(days[n])
    refs.current[n]?.focus()
  }
  return (
    <div className="v-dates" role="tablist" aria-label="픽업 날짜">
      {days.map((d, i) => {
        const count = countBy[d] ?? 0
        const empty = count === 0
        const sel = d === date
        return (
          <button
            key={d}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            aria-selected={sel}
            tabIndex={sel ? 0 : -1}
            aria-label={(d === today ? '오늘 ' : '') + mdKo(d) + ' ' + weekdayShort(d) + '요일, ' + (empty ? '준비 중' : '상품 ' + count + unit)}
            onClick={() => onSelect(d)}
            onKeyDown={(e) => onKey(e, i)}
            className={'v-dt' + (empty ? ' empty' : '')}
          >
            <span className="w">{d === today ? '오늘' : weekdayShort(d)}</span>
            <span className="d v-num">{dayOfMonth(d)}</span>
            <span className="c v-num">{empty ? '준비 중' : count + unit}</span>
          </button>
        )
      })}
    </div>
  )
}

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>([])
  const [days, setDays] = useState<DayCount[]>([])
  const [upcoming, setUpcoming] = useState<UpcomingProduct[]>([])
  const [extras, setExtras] = useState<ExtraMap>({})
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [cartItems, setCartItems] = useState<CartItem[]>([])
  const [now, setNow] = useState<Date | null>(null)
  const [selected, setSelected] = useState<Product | null>(null)
  const [date, setDate] = useState('')
  const [cat, setCat] = useState<CatFilter>('전체')
  const [pending, setPending] = useState<{ product: Product; qty: number } | null>(null)
  const [recent, setRecent] = useState<string[]>([])
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [recentQ, setRecentQ] = useState<string[]>([])
  const [compact, setCompact] = useState(false)
  const { toast, visible, showToast } = useToast()
  const loadRef = useRef<(initial: boolean) => Promise<number>>(async () => 0)
  const pickedRef = useRef(false)
  const datesRef = useRef<HTMLDivElement>(null)
  const extraIdsRef = useRef('')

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
        // 표시용 추가 정보(카테고리·정가·단가)는 상품 목록이 바뀔 때만 다시 받아요
        const ids = list.map((x) => x.id).sort().join(',')
        if (ids && ids !== extraIdsRef.current) {
          extraIdsRef.current = ids
          fetchExtras(list.map((x) => x.id)).then((m) => {
            if (alive) setExtras(m)
          })
        }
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
    Promise.resolve().then(() => {
      setCartItems(readCart())
      setRecent(readRecent())
      setRecentQ(readRecentQueries())
      if (new URLSearchParams(window.location.search).get('search') === '1') setSearching(true)
    })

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

  // 날짜 탭이 화면 위로 지나가면 고정 줄에 작은 날짜 표시
  useEffect(() => {
    const el = datesRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-56px 0px 0px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [loading, error])

  // 모바일 히어로 축소: CSS scroll-driven animation 미지원 브라우저용 대체 (rAF + passive scroll)
  const heroRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (searching) return
    const el = heroRef.current
    if (!el) return
    if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('animation-timeline: scroll()')) return
    const mqMobile = window.matchMedia('(max-width: 639.98px)')
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0
    const update = () => {
      raf = 0
      if (!mqMobile.matches || mqReduce.matches) {
        el.classList.remove('v-hero-js')
        el.style.removeProperty('--hero-p')
        return
      }
      el.classList.add('v-hero-js')
      const sm = 12.25 * parseFloat(getComputedStyle(document.documentElement).fontSize || '16')
      const lg = Math.max(sm, Math.min(window.innerHeight * 0.6, 40 * parseFloat(getComputedStyle(document.documentElement).fontSize || '16')))
      const range = Math.max(1, lg - sm)
      const p = Math.min(1, Math.max(0, window.scrollY / range))
      el.style.setProperty('--hero-p', p.toFixed(4))
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    mqMobile.addEventListener('change', onScroll)
    mqReduce.addEventListener('change', onScroll)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      mqMobile.removeEventListener('change', onScroll)
      mqReduce.removeEventListener('change', onScroll)
    }
  }, [searching])

  async function refresh() {
    if (refreshing) return
    setRefreshing(true)
    const count = await loadRef.current(false)
    setRefreshing(false)
    if (count === 0) showToast('아직 준비 중이에요. 조금만 기다려 주세요')
  }

  function putInCart(base: CartItem[], product: Product, qty: number, note?: string | null) {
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
    if (note !== null) showToast(note ?? '장바구니에 담았어요')
    return true
  }

  /** 담기: 장바구니와 픽업 날짜가 다르면 확인 시트를 띄워요 (한 주문 = 픽업 날짜 하나) */
  function addToCart(product: Product, qty = 1, silent = false) {
    const cart = readCart()
    // 예전 장바구니(날짜 정보 없음)는 오늘 상품만 담을 수 있던 때라 오늘로 봐요
    const cartDate = cartPickupDate(cart) ?? (cart.length > 0 ? today || todayKST() : null)
    if (cart.length > 0 && product.sale_date && cartDate && cartDate !== product.sale_date) {
      setCartItems(cart)
      setPending({ product, qty })
      return false
    }
    return putInCart(cart, product, qty, silent ? null : undefined)
  }

  /** 카드 스테퍼의 − : 1개 빼고, 0개가 되면 장바구니에서 빼요 */
  function decrease(product: Product) {
    const cart = readCart()
    const next = cart
      .map((i) => (i.id === product.id ? { ...i, quantity: i.quantity - 1 } : i))
      .filter((i) => i.quantity > 0)
    writeCart(next)
    setCartItems(next)
  }

  function switchDate() {
    if (!pending) return
    const { product, qty } = pending
    setPending(null)
    if (putInCart([], product, qty, '픽업 날짜를 ' + mdSlashW(product.sale_date || '') + '로 바꿨어요')) setSelected(null)
  }

  function openProduct(p: Product) {
    setSelected(p)
    setRecent(pushRecent(p.id))
  }

  const closeSheet = useCallback(() => setSelected(null), [])
  const keepCart = useCallback(() => setPending(null), [])
  const closeSearch = useCallback(() => {
    setSearching(false)
    if (new URLSearchParams(window.location.search).get('search') === '1') window.history.replaceState(null, '', '/')
  }, [])

  const cartCount = cartItems.length
  const cartTotal = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const cartDate = cartPickupDate(cartItems) ?? (cartCount > 0 ? today : null)
  const qtyById: Record<string, number> = Object.fromEntries(cartItems.map((item) => [item.id, item.quantity]))
  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])) as Record<string, Product>, [products])
  const catOf = useCallback((p: { id: string; name: string; description?: string | null }) => categoryOf(p.name, p.description ?? null, extras[p.id]), [extras])

  const isToday = !!date && date === today
  const dateProducts = useMemo(() => products.filter((p) => p.sale_date === date), [products, date])
  const catCounts = useMemo(() => {
    const m: Record<string, number> = {}
    for (const p of dateProducts) {
      const c = catOf(p)
      m[c] = (m[c] ?? 0) + 1
    }
    return m
  }, [dateProducts, catOf])
  const shownProducts = useMemo(() => (cat === '전체' ? dateProducts : dateProducts.filter((p) => catOf(p) === cat)), [dateProducts, cat, catOf])
  const shownUpcoming = useMemo(() => {
    const ids = new Set(products.map((p) => p.id))
    return upcoming.filter((u) => u.sale_date === date && !ids.has(u.id) && (cat === '전체' || catOf(u) === cat))
  }, [upcoming, products, date, cat, catOf])
  const recentShown = useMemo(() => recent.map((id) => byId[id]).filter((p): p is Product => !!p && p.sale_date === date), [recent, byId, date])
  const nextWithProducts = days.find((d) => d.product_count > 0 && d.sale_date !== date)?.sale_date ?? null
  const isEmpty = !loading && !error && products.length === 0 && upcoming.filter((u) => dayList.includes(u.sale_date)).length === 0
  const chips: CatFilter[] = ['전체', ...V4_CATEGORIES, ...(catCounts['기타'] ? (['기타'] as CatFilter[]) : [])]

  // 장바구니 패널·바에 쓸 상품 정보 (무게·정가)
  const cartRows = cartItems.map((it) => {
    const p = byId[it.id]
    const ex = extras[it.id]
    const orig = ex?.original_price && ex.original_price > it.price ? ex.original_price : null
    return { it, spec: p ? specLine(p.weight, p.composition) : '', orig }
  })
  const cartDiscount = cartRows.reduce((s, r) => s + (r.orig ? (r.orig - r.it.price) * r.it.quantity : 0), 0)

  function cardFor(product: Product) {
    const isSoldOut = product.stock <= 0
    const isLow = !isSoldOut && product.stock <= LOW_STOCK_BADGE
    const inCart = qtyById[product.id] || 0
    const name = displayName(product.name)
    const ex = extras[product.id]
    const pct = discountPct(product.price, ex?.original_price)
    const unit = unitLine(product.price, ex)
    const weight = (product.weight || '').trim()
    const future = !isToday && !!product.sale_date
    return (
      <li key={product.id} className={'v-pc' + (isSoldOut ? ' sold' : '')}>
        <div className="img">
          <button type="button" className="open" onClick={() => openProduct(product)} aria-label={name + ' 자세히 보기'}>
            <Photo src={product.image_url} alt="" />
          </button>
          {!isSoldOut && (
            <div className="v-badges">
              {isLow ? <span className="v-bdg low">품절임박</span> : product.today_only ? <span className="v-bdg today">오늘만</span> : future ? <span className="v-bdg v-num">{mdSlash(product.sale_date as string)} 픽업</span> : null}
            </div>
          )}
          {isSoldOut && <span className="v-soldlbl">품절</span>}
          {!isSoldOut &&
            (inCart > 0 ? (
              <div className="v-instep" role="group" aria-label={name + ' 수량'}>
                <button type="button" onClick={() => decrease(product)} aria-label={name + ' 하나 빼기'}>
                  <IMinus size={20} />
                </button>
                <span className="v-num" aria-live="polite">{inCart}</span>
                <button type="button" onClick={() => addToCart(product, 1, true)} disabled={inCart >= product.stock} aria-label={name + ' 하나 더 담기'}>
                  <IPlus size={20} />
                </button>
              </div>
            ) : (
              <button type="button" className="v-add" onClick={() => addToCart(product, 1, true)} aria-label={name + ' 장바구니에 담기'}>
                <IPlus size={22} />
              </button>
            ))}
        </div>
        <button type="button" className="tx" onClick={() => openProduct(product)} tabIndex={-1} aria-hidden="true">
          <span className="nm">
            {name}
            {weight && <span className="sp"> {weight}</span>}
          </span>
        </button>
        <PriceBlock price={product.price} pct={isSoldOut ? null : pct} original={ex?.original_price} unit={unit} muted={isSoldOut} />
        {isLow && <p className="v-left v-num">{product.stock}개 남았어요</p>}
      </li>
    )
  }

  const heroDate = today

  return (
    <div className="v4a">
      <IntroSplash />

      {searching ? (
        <SearchView
          query={query}
          setQuery={setQuery}
          products={products}
          extras={extras}
          today={today}
          qtyById={qtyById}
          recentQ={recentQ}
          onPickQuery={(q) => setQuery(q)}
          onCommitQuery={(q) => setRecentQ(pushRecentQuery(q))}
          onClose={closeSearch}
          onOpen={openProduct}
          onAdd={(p) => addToCart(p, 1)}
        />
      ) : (
        <>
          <StoreHeader cartCount={cartCount} onSearch={() => setSearching(true)} />

          <div className="ff-rise">
            <div className="v-wrap" style={{ paddingInline: 0 }}>
              <div className="v-layout sm:px-6 lg:px-8">
                <main style={{ paddingBottom: cartCount > 0 ? 'var(--pad-bottom-bar)' : '3rem' }} className="min-w-0">
                  {/* ───────── 히어로 ───────── */}
                  <div className="v-hero-wrap">
                    <section ref={heroRef} className="v-hero" aria-label="오늘의 마켓">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/images/market-hero.jpg" alt="" width={864} height={1152} fetchPriority="high" />
                      <div className="cap">
                        <p className="v-ov v-num">
                          {heroDate ? mdDot(heroDate) + ' ' + weekdayEn3(heroDate) + ' · ' : ''}TODAY’S MARKET
                        </p>
                        <h1 className="v-disp">
                          오늘 아침 들어온 것을
                          <br />
                          <b>당일 픽업</b>으로
                        </h1>
                        <p className="sub">
                          <span className="inline-flex items-center gap-1.5">
                            <IStore size={14} /> 결제는 받을 때 매장에서
                          </span>
                        </p>
                      </div>
                    </section>
                  </div>
                  <p className="v-cut">
                    <IStore size={16} />
                    당일 픽업 · 결제는 받을 때 매장에서
                  </p>

                  <div className="px-4 sm:px-0">
                    <>
                        {/* 날짜 탭 */}
                        <div ref={datesRef} className="pt-3.5 sm:pt-3">
                          {loading ? (
                            <div className="v-dates" aria-hidden="true">
                              {Array.from({ length: 5 }).map((_, i) => (
                                <div key={i} className="v-sk" style={{ height: '4.5rem' }} />
                              ))}
                            </div>
                          ) : (
                            !error && <DateTabs days={dayList} today={today} date={date} countBy={countBy} onSelect={setDate} />
                          )}
                        </div>

                        {/* 카테고리 칩 (스크롤하면 위에 붙어요) */}
                        {!loading && !error && !isEmpty && (
                          <div className="sticky z-20 -mx-4 px-4 sm:-mx-0 sm:px-0 pt-3 pb-1" style={{ top: 'var(--v-hdr-h, 3.5rem)', background: compact ? 'rgba(243,239,230,.96)' : 'transparent', borderBottom: compact ? '1px solid var(--c-line)' : '1px solid transparent' }}>
                            <div className="v-chips" role="group" aria-label="카테고리">
                              {compact && date && (
                                <button
                                  type="button"
                                  className="v-chip"
                                  style={{ background: 'var(--c-forest)', color: '#fff', boxShadow: 'none', fontWeight: 700 }}
                                  onClick={() => datesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                                  aria-label={'픽업 날짜 ' + mdKoW(date) + ', 날짜 바꾸기'}
                                >
                                  <span className="v-num">{dayOfMonth(date)} ({weekdayShort(date)})</span> {isToday ? '오늘' : '픽업'}
                                </button>
                              )}
                              {chips.map((c) => (
                                <button key={c} type="button" className="v-chip" aria-pressed={cat === c} onClick={() => setCat(c)}>
                                  {c}
                                  <small className="v-num">{c === '전체' ? dateProducts.length : catCounts[c] ?? 0}</small>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 미리 주문 안내 */}
                        {!loading && !error && date && !isToday && dateProducts.length + shownUpcoming.length > 0 && (
                          <div className="v-note mt-3">
                            <span className="dd" aria-hidden="true">
                              <b className="v-num">{dayOfMonth(date)}</b>
                              <small>{weekdayShort(date)}</small>
                            </span>
                            <div className="min-w-0">
                              <strong className="v-num">{mdKoW(date)} 픽업 상품</strong>
                              <p>미리 주문하면 그날 매장에서 받아요 · 결제는 받을 때 매장에서</p>
                            </div>
                          </div>
                        )}

                        {/* 섹션 머리 */}
                        <div className="v-sec">
                          <div className="min-w-0">
                            <p className="v-ov v-num">{!date || isToday ? 'TODAY’S MARKET' : 'PICKUP · ' + mdDot(date) + ' ' + weekdayEn3(date)}</p>
                            <h2>{!date || isToday ? '오늘 들어온 상품' : dayOfMonth(date) + '일에 받는 상품'}</h2>
                          </div>
                          {!loading && !error && <span className="meta v-num">{shownProducts.length + shownUpcoming.length}개</span>}
                        </div>

                        {loading ? (
                          <ul className="v-grid" aria-label="상품을 불러오는 중">
                            {Array.from({ length: 6 }).map((_, i) => (
                              <li key={i} aria-hidden="true">
                                <div className="v-sk" style={{ aspectRatio: '1 / 1' }} />
                                <div className="v-sk mt-2.5" style={{ height: '1rem', width: '75%' }} />
                                <div className="v-sk mt-2" style={{ height: '1.25rem', width: '50%' }} />
                                <div className="v-sk mt-1.5" style={{ height: '.75rem', width: '40%' }} />
                              </li>
                            ))}
                          </ul>
                        ) : error ? (
                          <div className="v-box v-empty" role="alert">
                            <h3>상품을 불러오지 못했어요</h3>
                            <p>연결이 불안정해요. 잠시 후 다시 시도해 주세요.</p>
                          </div>
                        ) : isEmpty ? (
                          <section className="v-box mt-5 v-empty" aria-live="polite">
                            <div className="ring">
                              <Sprout size={44} strokeWidth={1.5} />
                            </div>
                            <h2>
                              오늘의 신선 상품을
                              <br />
                              준비하고 있어요
                            </h2>
                            <p>상품이 올라오면 이곳에서 바로 주문할 수 있어요</p>
                            <div className="mt-5 flex justify-center">
                              <button type="button" onClick={refresh} disabled={refreshing} className="v-btn p sm" style={{ paddingInline: '1.5rem' }}>
                                {refreshing ? '확인하는 중…' : '새로고침'}
                              </button>
                            </div>
                          </section>
                        ) : shownProducts.length === 0 && shownUpcoming.length === 0 ? (
                          <section className="v-box v-empty">
                            <div className="ring">
                              <Sprout size={40} strokeWidth={1.5} />
                            </div>
                            <h3>
                              {cat !== '전체' && dateProducts.length > 0
                                ? cat + ' 상품이 없어요'
                                : (isToday ? '오늘 상품은' : mdKo(date) + '은') + ' 아직 준비 중이에요'}
                            </h3>
                            <p>{cat !== '전체' && dateProducts.length > 0 ? '다른 카테고리를 확인해 보세요' : '다른 날짜를 확인해 보세요'}</p>
                            {(() => {
                              if (cat !== '전체' && dateProducts.length > 0) {
                                return (
                                  <div className="mt-5 flex justify-center">
                                    <button type="button" onClick={() => setCat('전체')} className="v-btn p sm" style={{ paddingInline: '1.5rem' }}>
                                      전체 상품 보기
                                    </button>
                                  </div>
                                )
                              }
                              const target = isToday ? nextWithProducts : (countBy[today] ?? 0) > 0 ? today : nextWithProducts
                              if (!target) return null
                              return (
                                <div className="mt-5 flex justify-center">
                                  <button type="button" onClick={() => setDate(target)} className="v-btn p sm" style={{ paddingInline: '1.5rem' }}>
                                    {target === today ? '오늘 상품 보기' : mdSlashW(target) + ' 상품 보기'}
                                  </button>
                                </div>
                              )
                            })()}
                          </section>
                        ) : (
                          <ul className="v-grid">
                            {shownProducts.map((product) => cardFor(product))}

                            {/* 오픈 예정: 주문 불가 카드 */}
                            {shownUpcoming.map((u) => {
                              const label = now ? opensLabel(u.opens_at, now) : null
                              const name = displayName(u.name)
                              return (
                                <li key={u.id} className="v-pc soon" aria-label={name + ' 오픈 예정' + (label ? ', ' + label.line : '')}>
                                  <div className="img">
                                    <Photo src={u.image_url} alt="" />
                                    <div className="v-badges">
                                      <span className="v-bdg inline-flex items-center gap-1">
                                        <IClock size={12} strokeWidth={2} />
                                        {label ? label.badge : '오픈 예정'}
                                      </span>
                                    </div>
                                  </div>
                                  <p className="tx nm" style={{ color: 'var(--c-ink-2)' }}>{name}</p>
                                  <p className="v-price v-num mt-1">{u.price.toLocaleString()}원</p>
                                  <p className="v-unit v-num">{label ? label.line : '오픈 예정'}</p>
                                </li>
                              )
                            })}
                          </ul>
                        )}

                        {/* 최근 본 상품 */}
                        {!loading && !error && recentShown.length > 0 && (
                          <section aria-labelledby="recent-title" className="mt-4">
                            <div className="v-sec">
                              <div>
                                <p className="v-ov">RECENTLY VIEWED</p>
                                <h2 id="recent-title">최근 본 상품</h2>
                              </div>
                              <span className="meta">이 기기에서 본 상품</span>
                            </div>
                            <ul className="v-rail">
                              {recentShown.map((p) => (
                                <li key={p.id} className="v-mini">
                                  <div className="img">
                                    <button type="button" className="block w-full h-full" onClick={() => openProduct(p)} aria-label={displayName(p.name) + ' 자세히 보기'}>
                                      <Photo src={p.image_url} alt="" compact />
                                    </button>
                                    {p.stock > 0 && !(qtyById[p.id] > 0) && (
                                      <button type="button" className="v-add" onClick={() => addToCart(p, 1)} aria-label={displayName(p.name) + ' 장바구니에 담기'}>
                                        <IPlus size={20} />
                                      </button>
                                    )}
                                  </div>
                                  <p className="nm">{displayName(p.name)}</p>
                                  <p className="v-price v-num">{p.price.toLocaleString()}원</p>
                                </li>
                              ))}
                            </ul>
                          </section>
                        )}
                    </>
                  </div>

                  <footer className="px-4 sm:px-0 mt-12 pt-6 border-t" style={{ borderColor: 'var(--c-line)' }}>
                    <p className="text-[0.8125rem]" style={{ color: 'var(--c-ink-3)' }}>
                      프레시팜 · 매일 아침 입고 · 당일 픽업 · 현장 결제
                    </p>
                    <Link href="/order-lookup" className="v-link">
                      주문 내역 조회 <IArrow size={16} />
                    </Link>
                  </footer>
                </main>

                {/* 데스크톱: 오른쪽 고정 장바구니 패널 */}
                <aside className="v-panel" aria-label="장바구니">
                  <p className="v-ov">MY CART</p>
                  {cartCount === 0 ? (
                    <>
                      <p className="mt-1 text-[1.125rem] font-bold tracking-[-0.03em]">장바구니가 비어 있어요</p>
                      <p className="mt-1 text-[0.8125rem]" style={{ color: 'var(--c-ink-3)' }}>
                        + 를 누르면 여기에 담겨요. 한 주문은 픽업 날짜 하나예요.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-1 text-[1.125rem] font-bold tracking-[-0.03em] v-num">
                        {cartDate ? mdSlashW(cartDate) + (cartDate === today ? ' 오늘' : '') + ' 픽업' : '담은 상품'}
                      </p>
                      <ul className="mt-2">
                        {cartRows.map(({ it, spec, orig }) => (
                          <li key={it.id} className="v-row">
                            <div className="th">
                              <Photo src={it.image_url} alt="" compact />
                            </div>
                            <div className="tx">
                              <p className="n" style={{ fontSize: '.875rem' }}>{displayName(it.name)}</p>
                              <p className="s v-num">{[spec, it.quantity + '개'].filter(Boolean).join(' · ')}</p>
                            </div>
                            <div className="text-right">
                              {orig && <p className="v-orig v-num">{(orig * it.quantity).toLocaleString()}원</p>}
                              <p className="pr v-num">{(it.price * it.quantity).toLocaleString()}원</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <div className="v-sum t" aria-live="polite">
                        <span>결제 예정</span>
                        <span className="v-num">{cartTotal.toLocaleString()}원</span>
                      </div>
                      <p className="text-[0.75rem] v-num" style={{ color: 'var(--c-ink-3)' }}>
                        {cartDiscount > 0 ? '할인 −' + cartDiscount.toLocaleString() + '원 · ' : ''}결제는 매장에서
                      </p>
                      <Link href="/checkout" className="v-btn p mt-4" style={{ height: '3rem' }}>
                        주문하기
                      </Link>
                      <Link href="/cart" className="v-link w-full justify-center">
                        장바구니에서 수량 바꾸기
                      </Link>
                    </>
                  )}
                </aside>
              </div>
            </div>
          </div>

          {/* 하단 장바구니 바 (모바일·태블릿) */}
          {cartCount > 0 && !selected && !pending && (
            <div className="v-cbar-wrap has-panel">
              <Link href="/cart" className="v-cbar" aria-label={'장바구니 보기, ' + cartCount + '개, ' + cartTotal.toLocaleString() + '원' + (cartDate ? ', ' + mdSlashW(cartDate) + ' 픽업' : '')}>
                <span className="l">
                  <span className="n v-num">{cartCount}</span>
                  <span className="min-w-0">
                    {cartDate && <small className="v-num">{mdSlashW(cartDate)}{cartDate === today ? ' 오늘' : ''} 픽업</small>}
                    <strong>장바구니 보기</strong>
                  </span>
                </span>
                <span className="r v-num" aria-live="polite">{cartTotal.toLocaleString()}원</span>
              </Link>
            </div>
          )}
        </>
      )}

      {selected && (
        <ProductSheetV4
          product={selected}
          extra={extras[selected.id]}
          category={catOf(selected)}
          inCart={qtyById[selected.id] || 0}
          isToday={selected.sale_date === today}
          onClose={closeSheet}
          onAdd={(q) => {
            if (addToCart(selected, q)) setSelected(null)
          }}
        />
      )}

      {pending && cartDate && pending.product.sale_date && (
        <SwitchSheetV4
          cart={cartItems}
          cartDate={cartDate}
          productName={displayName(pending.product.name)}
          qty={pending.qty}
          nextDate={pending.product.sale_date}
          onKeep={keepCart}
          onSwitch={switchDate}
        />
      )}
      <Toast toast={toast} visible={visible} below={cartCount > 0 && !selected && !pending && !searching} />
    </div>
  )
}

/* ───────── 상품 상세 시트 ───────── */
function ProductSheetV4({
  product,
  extra,
  category,
  inCart,
  isToday,
  onClose,
  onAdd,
}: {
  product: Product
  extra?: ExtraMap[string]
  category: V4Category
  inCart: number
  isToday: boolean
  onClose: () => void
  onAdd: (qty: number) => void
}) {
  const [qty, setQty] = useState(1)
  const closeRef = useRef<HTMLButtonElement>(null)
  const soldOut = product.stock <= 0
  const max = Math.max(0, product.stock - inCart)
  const name = displayName(product.name)
  const pct = discountPct(product.price, extra?.original_price)
  const unit = unitLine(product.price, extra)
  const storage = product.storage_type ? STORAGE_LABEL[product.storage_type] : null
  const expiry = expiryLabel(product.sale_date, product.shelf_life_days)
  const isLow = !soldOut && product.stock <= LOW_STOCK_BADGE
  const rows: [string, string][] = []
  const spec = specLine(product.weight, product.composition)
  if (spec) rows.push(['중량·구성', spec])
  if (product.origin) rows.push(['원산지', [product.origin, product.origin_note].filter(Boolean).join(' · ')])
  if (storage) rows.push(['보관', [storage.title, product.storage_note].filter(Boolean).join(' · ')])
  if (expiry || product.expiry_note) rows.push(['소비기한', [expiry, product.expiry_note].filter(Boolean).join(' · ')])
  rows.push(['결제', '픽업할 때 매장에서 (현장 결제)'])
  const titleId = 'ps-title-' + product.id.slice(0, 8)

  return (
    <Sheet
      onClose={onClose}
      labelledBy={titleId}
      initialFocus={closeRef}
      footer={
        soldOut ? (
          <button type="button" className="v-btn" disabled>
            품절됐어요
          </button>
        ) : (
          <>
            <div className="v-step lg" role="group" aria-label="수량">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="수량 빼기">
                <IMinus size={20} />
              </button>
              <span className="v-num" aria-live="polite">{qty}</span>
              <button type="button" onClick={() => setQty((q) => Math.min(Math.max(1, max), q + 1))} disabled={qty >= max} aria-label="수량 더하기">
                <IPlus size={20} />
              </button>
            </div>
            <button type="button" className="v-btn p v-num flex-1" style={{ width: 'auto' }} disabled={max <= 0} onClick={() => onAdd(qty)}>
              {max <= 0 ? '재고만큼 담았어요' : qty + '개 담기 · ' + (product.price * qty).toLocaleString() + '원'}
            </button>
          </>
        )
      }
    >
      <div className="relative mt-3">
        <div className="relative overflow-hidden" style={{ aspectRatio: '1 / 0.78', borderRadius: 'var(--r-sm)', background: 'var(--c-tile)' }}>
          <Photo src={product.image_url} alt={name} />
          {soldOut && <span className="v-soldlbl">품절</span>}
        </div>
        <div className="v-badges">
          {isLow ? <span className="v-bdg low">품절임박</span> : product.today_only && !soldOut ? <span className="v-bdg today">오늘만</span> : null}
        </div>
        <button ref={closeRef} type="button" onClick={onClose} className="v-x" aria-label="닫기">
          <IClose />
        </button>
      </div>
      <p className="mt-4 text-[0.8125rem] font-bold v-num" style={{ color: 'var(--c-accent)' }}>
        {[category !== '기타' ? category : null, product.sale_date ? mdSlashW(product.sale_date) + (isToday ? ' 당일 픽업' : ' 픽업 · 미리 주문') : null].filter(Boolean).join(' · ')}
      </p>
      <h2 id={titleId} className="mt-1 text-[1.375rem] leading-snug font-bold tracking-[-0.03em]">
        {name}
        {product.weight && <span style={{ color: 'var(--c-ink-2)', fontWeight: 500 }}> {product.weight}</span>}
      </h2>
      <div className="mt-2">
        <PriceBlock size="sheet" price={product.price} pct={soldOut ? null : pct} original={extra?.original_price} unit={unit} />
      </div>
      {!soldOut && product.stock <= 20 && (
        <p className="mt-1 text-[0.8125rem] font-semibold v-num" style={{ color: isLow ? 'var(--c-danger)' : 'var(--c-ink-3)' }}>
          {product.stock}개 남았어요
        </p>
      )}
      <dl className="mt-4 pt-3 border-t text-[0.9375rem]" style={{ borderColor: 'var(--c-line)' }}>
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-4 py-1.5">
            <dt className="w-[4.5rem] flex-none" style={{ color: 'var(--c-ink-3)' }}>
              {k}
            </dt>
            <dd className="min-w-0 break-keep">{v}</dd>
          </div>
        ))}
      </dl>
      {product.description && (
        <p className="mt-3 mb-2 text-[0.9375rem] leading-relaxed whitespace-pre-line" style={{ color: 'var(--c-ink-2)' }}>
          {product.description}
        </p>
      )}
      <div className="h-2" />
    </Sheet>
  )
}

/* ───────── 다른 날짜 확인 시트 ───────── */
function SwitchSheetV4({
  cart,
  cartDate,
  productName,
  qty,
  nextDate,
  onKeep,
  onSwitch,
}: {
  cart: CartItem[]
  cartDate: string
  productName: string
  qty: number
  nextDate: string
  onKeep: () => void
  onSwitch: () => void
}) {
  const keepRef = useRef<HTMLButtonElement>(null)
  const total = cart.reduce((s, i) => s + i.price * i.quantity, 0)
  return (
    <Sheet
      onClose={onKeep}
      labelledBy="pickup-switch-title"
      initialFocus={keepRef}
      footer={
        <>
          <button ref={keepRef} type="button" className="v-btn s flex-1" style={{ width: 'auto' }} onClick={onKeep}>
            그대로 두기
          </button>
          <button type="button" className="v-btn p flex-1" style={{ width: 'auto' }} onClick={onSwitch}>
            비우고 담기
          </button>
        </>
      }
    >
      <div className="pt-5">
        <span className="grid place-items-center w-11 h-11" style={{ background: 'var(--c-mint)', color: 'var(--c-accent)', borderRadius: 'var(--r-sm)' }} aria-hidden="true">
          <ISwap />
        </span>
        <h2 id="pickup-switch-title" className="mt-4 text-[1.375rem] font-bold tracking-[-0.03em]">
          픽업 날짜를 바꿀까요?
        </h2>
        <p className="mt-2 text-[0.9375rem] leading-relaxed break-keep" style={{ color: 'var(--c-ink-2)' }}>
          한 주문은 한 날짜에만 받을 수 있어요. {productName}{josa(productName, '을/를')} 담으려면 지금 장바구니를 비워야 해요.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="p-4" style={{ background: 'var(--c-bg)', borderRadius: 'var(--r-md)', boxShadow: 'inset 0 0 0 1px var(--c-line)' }}>
            <p className="text-[0.8125rem] font-semibold" style={{ color: 'var(--c-ink-2)' }}>지금 장바구니</p>
            <p className="mt-1 text-[1.5rem] font-extrabold tracking-[-0.03em] v-num">
              {mdDot(cartDate)} <small className="text-[0.9375rem] font-semibold">{weekdayShort(cartDate)}</small>
            </p>
            <p className="text-[0.75rem] v-num" style={{ color: 'var(--c-ink-3)' }}>
              {cart.length}개 상품 · {total.toLocaleString()}원
            </p>
          </div>
          <div className="p-4 text-white on-dark" style={{ background: 'var(--c-forest)', borderRadius: 'var(--r-md)' }}>
            <p className="text-[0.8125rem] font-semibold" style={{ color: 'var(--c-mint)' }}>바꿀 픽업 날짜</p>
            <p className="mt-1 text-[1.5rem] font-extrabold tracking-[-0.03em] v-num">
              {mdDot(nextDate)} <small className="text-[0.9375rem] font-semibold">{weekdayShort(nextDate)}</small>
            </p>
            <p className="text-[0.75rem] truncate" style={{ color: 'var(--c-mint)' }}>
              {productName} {qty}개
            </p>
          </div>
        </div>
      </div>
    </Sheet>
  )
}

/* ───────── 검색 (오늘~4일 뒤 판매 상품에서 찾기) ───────── */
function norm(s: string) {
  return s.replace(/\s+/g, '').toLowerCase()
}
function SearchView({
  query,
  setQuery,
  products,
  extras,
  today,
  qtyById,
  recentQ,
  onPickQuery,
  onCommitQuery,
  onClose,
  onOpen,
  onAdd,
}: {
  query: string
  setQuery: (q: string) => void
  products: Product[]
  extras: ExtraMap
  today: string
  qtyById: Record<string, number>
  recentQ: string[]
  onPickQuery: (q: string) => void
  onCommitQuery: (q: string) => void
  onClose: () => void
  onOpen: (p: Product) => void
  onAdd: (p: Product) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    inputRef.current?.focus()
    window.scrollTo(0, 0)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  const q = norm(query)
  const results = q ? products.filter((p) => norm(displayName(p.name) + ' ' + (p.description || '')).includes(q)) : []
  const groups: { date: string; items: Product[] }[] = []
  for (const p of [...results].sort((a, b) => (a.sale_date || '').localeCompare(b.sale_date || ''))) {
    const d = p.sale_date || today
    const g = groups.find((x) => x.date === d)
    if (g) g.items.push(p)
    else groups.push({ date: d, items: [p] })
  }
  const suggestions = products.filter((p) => p.sale_date === today && p.stock > 0).slice(0, 6)

  return (
    <div className="min-h-dvh">
      <header className="v-back">
        <form
          className="v-narrow flex items-center gap-1 py-2"
          style={{ paddingInline: '.375rem 1rem' }}
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            onCommitQuery(query)
            inputRef.current?.blur()
          }}
        >
          <button type="button" className="v-ibtn" aria-label="검색 닫기" onClick={onClose}>
            <IBack />
          </button>
          <label className="relative flex-1 min-w-0">
            <span className="v-sr">상품 검색</span>
            <ISearch size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="상품을 검색해 보세요"
              className="v-in"
              style={{ paddingLeft: '2.5rem', paddingRight: query ? '2.75rem' : '1rem', height: '3rem' }}
            />
            {query && (
              <button type="button" className="v-ibtn absolute right-0.5 top-1/2 -translate-y-1/2" aria-label="검색어 지우기" onClick={() => setQuery('')}>
                <IClose size={18} />
              </button>
            )}
          </label>
        </form>
      </header>
      <main className="v-narrow pb-16">
        {q ? (
          <>
            <div className="pt-2 pb-3" aria-live="polite">
              <p className="text-[1.0625rem] font-bold tracking-[-0.02em]">
                ‘{query.trim()}’ 검색 결과 <span className="v-num" style={{ color: 'var(--c-accent)' }}>{results.length}</span>
              </p>
              <p className="text-[0.8125rem]" style={{ color: 'var(--c-ink-3)' }}>
                오늘부터 4일 뒤까지 픽업할 수 있는 상품에서 찾았어요
              </p>
            </div>
            {groups.length === 0 ? (
              <section className="v-empty">
                <div className="ring">
                  <ISearch size={36} />
                </div>
                <h2>찾는 상품이 없어요</h2>
                <p>다른 이름으로 찾아보거나, 오늘 상품을 둘러보세요</p>
              </section>
            ) : (
              groups.map((g) => (
                <section key={g.date} className="v-box mb-2" aria-label={mdSlashW(g.date) + ' 픽업 상품'}>
                  <p className="v-ov v-num" style={{ letterSpacing: '.08em' }}>
                    {mdSlashW(g.date)} {g.date === today ? '오늘 픽업' : '픽업'}
                  </p>
                  <ul>
                    {g.items.map((p) => {
                      const ex = extras[p.id]
                      const unit = unitLine(p.price, ex)
                      const sold = p.stock <= 0
                      const inCart = qtyById[p.id] || 0
                      return (
                        <li key={p.id} className="v-row">
                          <button type="button" className="th" onClick={() => onOpen(p)} aria-label={displayName(p.name) + ' 자세히 보기'} style={{ width: '5rem', height: '5rem' }}>
                            <Photo src={p.image_url} alt="" compact />
                          </button>
                          <div className="tx">
                            <p className="n" style={{ fontWeight: 500 }}>
                              {displayName(p.name)}
                              {p.weight && <span style={{ color: 'var(--c-ink-3)' }}> {p.weight}</span>}
                            </p>
                            <p className="v-price v-num" style={sold ? { color: 'var(--c-ink-3)' } : undefined}>{p.price.toLocaleString()}원</p>
                            {unit && <p className="v-unit v-num">{unit}</p>}
                            {sold && <p className="v-left">품절</p>}
                          </div>
                          {sold ? (
                            <span className="v-bdg" style={{ fontSize: '.8125rem', padding: '.25rem .5rem' }}>품절</span>
                          ) : (
                            <button type="button" className="v-add" style={{ position: 'static' }} onClick={() => onAdd(p)} aria-label={displayName(p.name) + ' 장바구니에 담기' + (inCart ? ', 지금 ' + inCart + '개' : '')}>
                              <IPlus size={22} />
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </section>
              ))
            )}
            {groups.length === 0 && suggestions.length > 0 && <Suggest items={suggestions} onOpen={onOpen} />}
          </>
        ) : (
          <>
            {recentQ.length > 0 && (
              <section className="pt-3">
                <h2 className="text-[0.9375rem] font-bold" style={{ color: 'var(--c-ink-2)' }}>최근 검색어</h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {recentQ.map((t) => (
                    <button key={t} type="button" className="v-chip" onClick={() => onPickQuery(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </section>
            )}
            {suggestions.length > 0 && <Suggest items={suggestions} onOpen={onOpen} />}
          </>
        )}
      </main>
    </div>
  )
}

function Suggest({ items, onOpen }: { items: Product[]; onOpen: (p: Product) => void }) {
  return (
    <section className="pt-6">
      <p className="v-ov">TODAY’S MARKET</p>
      <h2 className="text-[1.125rem] font-bold tracking-[-0.03em]">오늘 상품 둘러보기</h2>
      <ul className="v-rail mt-3">
        {items.map((p) => (
          <li key={p.id} className="v-mini">
            <button type="button" className="img block" onClick={() => onOpen(p)} aria-label={displayName(p.name) + ' 자세히 보기'}>
              <Photo src={p.image_url} alt="" compact />
            </button>
            <p className="nm">{displayName(p.name)}</p>
            <p className="v-price v-num">{p.price.toLocaleString()}원</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
