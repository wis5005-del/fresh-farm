'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import type { Product, Review, UpcomingProduct } from '@/types'
import { Wordmark } from '@/components/Brand'
import { ProductImage } from '@/components/ProductImage'
import { ProductSheet } from '@/components/ProductSheet'
import { ReviewCard } from '@/components/ReviewCard'
import { Toast, useToast } from '@/components/Toast'
import { BottomBar } from '@/components/BottomBar'
import {
  BagIcon,
  PlusIcon,
  CheckIcon,
  StoreIcon,
  CardIcon,
  ReceiptIcon,
  ChevronRightIcon,
  ChatIcon,
  ClockIcon,
} from '@/components/Icons'
import { LOW_STOCK, opensLabel } from '@/lib/product-info'

type CartItem = { id: string; name: string; price: number; image_url: string | null; stock: number; quantity: number }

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

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>([])
  const [upcoming, setUpcoming] = useState<UpcomingProduct[]>([])
  const [reviews, setReviews] = useState<Review[]>([])
  const [reviewTotal, setReviewTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cartItems, setCartItems] = useState<CartItem[]>([])
  const [dateLabel, setDateLabel] = useState('')
  const [now, setNow] = useState<Date | null>(null)
  const [selected, setSelected] = useState<Product | null>(null)
  const { toast, visible, showToast } = useToast()

  // 오늘 날짜·현재 시각 (브라우저에서만 계산, 한국 시간 기준)
  useEffect(() => {
    const tick = () => {
      const d = new Date()
      setNow(d)
      setDateLabel(d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' }))
    }
    tick()
    const t = setInterval(tick, 60000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let alive = true

    // 날짜(한국 시간 오늘)와 공개 시각 판단은 매 요청마다 DB 시계로 합니다.
    // 그래서 새로 올린 상품이 바로 보이고, 예약 상품은 시각이 되면 재배포 없이 저절로 나타나요.
    async function load(initial: boolean) {
      const supabase = createClient()
      const [p, u] = await Promise.all([supabase.rpc('public_products'), supabase.rpc('public_upcoming_products')])
      if (!alive) return
      if (p.error) {
        if (initial) setError(p.error.message || '상품을 불러오지 못했습니다')
      } else {
        setError('')
        setProducts((p.data as Product[]) || [])
      }
      if (!u.error) setUpcoming((u.data as UpcomingProduct[]) || [])
      if (initial) setLoading(false)
    }

    async function loadReviews() {
      const supabase = createClient()
      const [r, s] = await Promise.all([
        supabase.rpc('public_reviews', { p_limit: 10 }),
        supabase.rpc('public_review_summary'),
      ])
      if (!alive) return
      if (!r.error) setReviews((r.data as Review[]) || [])
      if (!s.error && s.data) setReviewTotal(Number((s.data as { total: number }).total) || 0)
    }

    load(true)
    loadReviews()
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

  return (
    <div className="min-h-screen bg-bg">
      {/* 헤더 */}
      <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-line-soft">
        <div className="container-page h-14 flex items-center justify-between">
          <Link href="/" aria-label="프레시팜 홈">
            <Wordmark />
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

      <main className="container-page pt-8 pb-16">
        {/* 소개 영역 */}
        <section className="mb-8">
          <p className="h-[18px] text-caption font-medium text-text-3">{dateLabel}</p>
          <h1 className="mt-1 text-display font-bold tracking-[-0.03em]">오늘의 상품</h1>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="chip">
              <StoreIcon className="w-4 h-4 text-accent" /> 매장 픽업
            </span>
            <span className="chip">
              <CardIcon className="w-4 h-4 text-accent" /> 현장 결제
            </span>
            {!loading && !error && products.length > 0 && <span className="chip num">{`${products.length}개 상품`}</span>}
          </div>
        </section>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-8 md:gap-x-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <div className="aspect-square rounded-[12px] skeleton" />
                <div className="mt-3 h-4 w-3/4 rounded skeleton" />
                <div className="mt-2 h-5 w-1/2 rounded skeleton" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="card p-8 text-center">
            <p className="text-headline font-semibold">상품을 불러오지 못했습니다</p>
            <p className="mt-1 text-caption text-text-3">{error}</p>
          </div>
        ) : products.length === 0 && upcoming.length === 0 ? (
          <div className="card py-16 px-6 text-center">
            <div className="mx-auto w-14 h-14 rounded-full bg-fill grid place-items-center text-text-3">
              <BagIcon className="w-7 h-7" strokeWidth={1.5} />
            </div>
            <p className="mt-4 text-headline font-semibold">오늘 준비된 상품이 없습니다</p>
            <p className="mt-1 text-body text-text-3">내일 신선한 상품으로 찾아올게요</p>
          </div>
        ) : (
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-3 gap-y-8 md:gap-x-5 md:gap-y-10">
            {products.map((product, i) => {
              const isSoldOut = product.stock <= 0
              const isLow = !isSoldOut && product.stock <= LOW_STOCK
              const inCart = qtyById[product.id] || 0

              return (
                <li key={product.id} className="fade-up" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSelected(product)}
                      className="block w-full rounded-[12px] focus-visible:outline-2 focus-visible:outline-accent"
                      aria-label={`${product.name} 자세히 보기`}
                    >
                      <ProductImage
                        src={product.image_url}
                        alt={product.name}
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
                        aria-label={
                          inCart > 0 ? `${product.name} 장바구니에 ${inCart}개 담김, 하나 더 담기` : `${product.name} 장바구니에 담기`
                        }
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
                    <h2 className={`text-body line-clamp-2 tracking-[-0.02em] ${isSoldOut ? 'text-text-4' : 'text-text'}`}>
                      {product.name}
                    </h2>
                    <p className={`mt-1 text-headline font-bold num ${isSoldOut ? 'text-text-4' : ''}`}>
                      {product.price.toLocaleString()}
                      <span className="font-semibold">원</span>
                    </p>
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
            {upcoming.map((u, i) => {
              const label = now ? opensLabel(u.opens_at, now) : null
              return (
                <li
                  key={u.id}
                  className="fade-up"
                  style={{ animationDelay: `${Math.min(products.length + i, 8) * 30}ms` }}
                  aria-label={`${u.name} 오픈 예정${label ? `, ${label.line}` : ''}`}
                >
                  <div className="relative">
                    <ProductImage src={u.image_url} alt={u.name} className="w-full aspect-square rounded-[12px] opacity-60" />
                    <span className="absolute left-2.5 top-2.5 h-6 px-2.5 rounded-full bg-surface/95 text-micro leading-6 font-semibold text-text-2 inline-flex items-center gap-1">
                      <ClockIcon className="w-3 h-3" strokeWidth={2} />
                      {label ? label.badge : '오픈 예정'}
                    </span>
                  </div>
                  <div className="mt-3 px-0.5">
                    <h2 className="text-body text-text-2 line-clamp-2 tracking-[-0.02em]">{u.name}</h2>
                    <p className="mt-1 text-headline font-bold num">
                      {u.price.toLocaleString()}
                      <span className="font-semibold">원</span>
                    </p>
                    <p className="mt-1 text-caption text-text-3 num">{label ? label.line : '오픈 예정'}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}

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

      <footer className="border-t border-line-soft bg-surface">
        <div className={`container-page py-10 ${cartCount > 0 ? 'pb-36' : ''}`}>
          <Wordmark />
          <p className="mt-3 text-caption text-text-3">매일 새로 들어오는 신선한 농산물 · 매장 픽업 · 현장 결제</p>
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
