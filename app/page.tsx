'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { Product } from '@/types'
import { Logo, Sprout } from '@/components/Logo'
import { Lamps, ProduceShelf } from '@/components/Hero'
import { BasketIcon, PlusIcon, PinIcon, WalletIcon } from '@/components/Icons'

export default function HomePage() {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cartCount, setCartCount] = useState(0)

  useEffect(() => {
    async function load() {
      const supabase = createClient()
      const today = new Date().toISOString().split('T')[0]

      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('is_active', true)
        .eq('sale_date', today)
        .order('sort_order', { ascending: true })

      if (error) {
        setError(error.message || '상품을 불러오지 못했습니다')
      } else {
        setProducts((data as Product[]) || [])
      }
      setLoading(false)
    }

    load()
    updateCartCount()
  }, [])

  function updateCartCount() {
    const cart = JSON.parse(localStorage.getItem('cart') || '[]')
    setCartCount(cart.length)
  }

  function addToCart(product: Product) {
    const cart = JSON.parse(localStorage.getItem('cart') || '[]')
    const existing = cart.find((item: any) => item.id === product.id)

    if (existing) {
      existing.quantity += 1
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        price: product.price,
        image_url: product.image_url,
        stock: product.stock,
        quantity: 1,
      })
    }

    localStorage.setItem('cart', JSON.stringify(cart))
    updateCartCount()
    alert(`${product.name}을(를) 장바구니에 담았습니다.`)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-ink flex items-center justify-center">
        <div className="text-center text-white">
          <Sprout className="w-16 h-16 mx-auto sway" />
          <p className="font-extrabold text-lg mt-3 tracking-tight">신선한 상품을 준비하는 중...</p>
          <p className="text-sm text-faint mt-1">오늘 아침 수확한 농산물을 담고 있어요</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-snow flex items-center justify-center p-6">
        <div className="tile p-6 max-w-md w-full text-center">
          <p className="font-extrabold text-lg text-wine">상품을 불러오지 못했습니다</p>
          <p className="text-sm text-mute mt-2">{error}</p>
        </div>
      </div>
    )
  }

  const now = new Date()
  const dateLabel = now.toLocaleDateString('ko-KR', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  })

  return (
    <div className="min-h-screen bg-snow pb-24">
      {/* 상단 바: 차콜 + 로고 + 장바구니 */}
      <header className="bg-ink sticky top-0 z-40">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between">
          <Logo size="md" />
          <a
            href="/cart"
            aria-label={`장바구니 ${cartCount}개`}
            className="relative w-12 h-12 grid place-items-center text-white active:bg-white/15"
          >
            <BasketIcon className="w-7 h-7" />
            {cartCount > 0 && (
              <span className="absolute top-0.5 right-0 min-w-5 h-5 px-1 bg-sun text-ink text-[0.7rem] font-heading font-extrabold rounded-full grid place-items-center">
                {cartCount}
              </span>
            )}
          </a>
        </div>
      </header>

      {/* 히어로: 진열대 일러스트 + 반투명 안내 박스 */}
      <section className="relative bg-[linear-gradient(180deg,#171717_0%,#2a251f_100%)] overflow-hidden">
        <Lamps className="absolute inset-x-0 top-0 h-28 pointer-events-none" />
        <div className="relative max-w-3xl mx-auto px-5 pt-24 pb-24">
          <div className="bg-white/92 backdrop-blur-[2px] rounded-tl-[2.6rem] rounded-br-[2.6rem] rounded-tr-xl rounded-bl-xl px-6 py-7 text-center shadow-[0_12px_30px_-12px_rgba(0,0,0,0.6)]">
            <p className="eyebrow">Today&apos;s harvest</p>
            <h1 className="h-title text-[2.4rem] leading-[1.15] mt-1">오늘의 수확</h1>
            <p className="text-ink-2 mt-2 text-[0.95rem] leading-relaxed">
              오늘 아침 거둔 신선함을 직접 가지러 오세요.
            </p>
            <p className="mt-3 text-sm text-ink-2">
              <strong className="text-ink">{dateLabel}</strong>
              {products.length > 0 && (
                <>
                  {' · '}
                  <strong className="text-ink">오늘 {products.length}가지</strong>
                </>
              )}
            </p>
          </div>
        </div>
        <ProduceShelf className="absolute inset-x-0 bottom-0 h-24" />
      </section>

      {/* 와인색 안내 띠 */}
      <section className="band px-4 py-4">
        <p className="font-heading font-bold tracking-[0.16em] text-[0.8rem] uppercase">Pickup only</p>
        <p className="mt-1 text-[0.95rem] flex items-center justify-center gap-x-4 gap-y-1 flex-wrap">
          <span className="inline-flex items-center gap-1.5">
            <PinIcon className="w-4 h-4" /> 픽업 전용
          </span>
          <span className="inline-flex items-center gap-1.5">
            <WalletIcon className="w-4 h-4" /> 현장 결제
          </span>
        </p>
      </section>

      <main className="panel pt-8 pb-6 px-4">
        {products.length === 0 ? (
          <div className="text-center py-16">
            <Sprout className="w-20 h-20 mx-auto text-ink" />
            <p className="h-title text-2xl mt-4">오늘 준비된 상품이 없습니다</p>
            <p className="text-sm text-mute mt-2">내일 신선한 상품으로 찾아올게요</p>
          </div>
        ) : (
          <>
            <div className="mb-4">
              <p className="eyebrow">Fresh today</p>
              <h2 className="h-title text-[1.6rem] leading-tight">오늘 나온 농산물</h2>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {products.map((product, i) => {
                const isSoldOut = product.stock <= 0
                const isLow = !isSoldOut && product.stock <= 3

                return (
                  <div
                    key={product.id}
                    className="tile overflow-hidden flex flex-col rise"
                    style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                  >
                    {/* 이미지는 카드에 꽉 차게 (관리자가 올린 사진이 그대로 돋보이도록) */}
                    <div className="relative bg-[#efefef]">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className={`w-full aspect-square object-cover ${isSoldOut ? 'grayscale opacity-60' : ''}`}
                        />
                      ) : (
                        <div className="w-full aspect-square grid place-items-center">
                          <span className="text-5xl">🍎</span>
                        </div>
                      )}
                      {isSoldOut && (
                        <div className="absolute inset-0 bg-ink/45 grid place-items-center">
                          <span className="border-2 border-white text-white font-extrabold tracking-wide px-5 py-1.5 text-lg">
                            품절
                          </span>
                        </div>
                      )}
                      {isLow && (
                        <span className="absolute top-0 left-0 bg-sun text-ink text-[0.72rem] font-extrabold px-2.5 py-1">
                          {product.stock}개 남음
                        </span>
                      )}
                    </div>

                    <div className="p-3 flex flex-col flex-1">
                      <h3 className="font-bold text-[0.95rem] leading-snug text-ink line-clamp-2 min-h-[2.6em] tracking-[-0.02em]">
                        {product.name}
                      </h3>
                      <p className="font-heading font-bold text-[1.25rem] text-leaf-500 mt-1.5 leading-none">
                        {product.price.toLocaleString()}
                        <span className="font-sans text-sm font-bold ml-0.5">원</span>
                      </p>
                      <p className={`text-xs mt-1.5 font-semibold ${isSoldOut ? 'text-wine' : 'text-mute'}`}>
                        {isSoldOut ? '품절' : `재고 ${product.stock}개`}
                      </p>

                      <div className="mt-auto pt-3">
                        {isSoldOut ? (
                          <button
                            disabled
                            className="w-full py-2.5 rounded-[2px] text-sm font-bold bg-[#ececec] text-faint cursor-not-allowed"
                          >
                            품절
                          </button>
                        ) : (
                          <button
                            onClick={() => addToCart(product)}
                            className="w-full inline-flex items-center justify-center gap-1 py-2.5 rounded-[2px] text-sm font-bold bg-wine text-white hover:bg-wine-700 active:translate-y-px transition"
                          >
                            <PlusIcon className="w-4 h-4" /> 담기
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}

        {/* 한마디 */}
        <blockquote className="mt-12 text-center px-2">
          <span className="font-heading text-7xl leading-none text-[#d6d6d6] select-none">&ldquo;</span>
          <p className="-mt-6 italic text-ink-2 leading-relaxed">
            오늘 수확한 것만, 오늘 가져가세요.
            <br />
            신선함은 기다려 주지 않으니까요.
          </p>
          <p className="eyebrow mt-3">프레시팜 · Fresh Farm</p>
        </blockquote>
      </main>

      {/* 어두운 하단: 픽업 안내 + 버튼 */}
      <footer>
        <section className="bg-[radial-gradient(ellipse_at_30%_20%,#1f5a50_0%,#123b34_55%,#0c2a25_100%)] text-white px-5 py-10 text-center">
          <p className="eyebrow !text-sun">Pickup guide</p>
          <h2 className="font-extrabold text-2xl tracking-[-0.03em] mt-1">직접 받아 가는 신선함</h2>
          <p className="text-sm text-white/80 mt-2 leading-relaxed">
            주문하신 상품은 픽업 시간에 방문해서 받아 가세요.
            <br />
            결제는 현장에서 해요.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-4">
            <a href="/order-lookup" className="btn-outline-dark">
              주문 내역 조회
            </a>
            <a href="/cart" className="btn-outline-dark">
              장바구니
            </a>
          </div>
        </section>
        <section className="bg-ink text-center py-8 px-4">
          <div className="flex justify-center">
            <Logo size="md" />
          </div>
          <p className="text-xs text-faint mt-4">오늘 수확한 신선한 농산물 · 픽업 전용 · 현장 결제</p>
        </section>
        <section className="bg-[#111] text-center py-3 text-xs text-faint">
          © 프레시팜 · All rights reserved
        </section>
      </footer>

      {/* 하단 떠 있는 장바구니 바 */}
      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4 pt-6 bg-gradient-to-t from-white via-white/90 to-transparent pointer-events-none">
          <a href="/cart" className="btn-primary max-w-md mx-auto pointer-events-auto justify-between shadow-[0_8px_20px_-8px_rgba(140,33,49,0.7)]">
            <span className="inline-flex items-center gap-2">
              <BasketIcon className="w-5 h-5" /> 장바구니 보기
            </span>
            <span className="bg-sun text-ink font-heading text-sm font-extrabold min-w-7 h-7 px-2 rounded-full grid place-items-center">
              {cartCount}
            </span>
          </a>
        </div>
      )}
    </div>
  )
}
