'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { Product } from '@/types'
import { Logo, Sprout } from '@/components/Logo'
import { Wave } from '@/components/Wave'
import { BasketIcon, PlusIcon, PinIcon, WalletIcon, CheckIcon } from '@/components/Icons'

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
      <div className="min-h-screen paper-bg flex items-center justify-center">
        <div className="text-center">
          <div className="w-20 h-20 mx-auto mb-4 rounded-full bg-leaf-100 grid place-items-center text-leaf-700">
            <Sprout className="w-12 h-12 sway" />
          </div>
          <p className="font-display text-xl text-leaf-700">신선한 상품을 준비하는 중...</p>
          <p className="text-sm text-bark-soft mt-1">오늘 아침 수확한 농산물을 담고 있어요</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen paper-bg flex items-center justify-center p-6">
        <div className="card p-6 max-w-md w-full text-center">
          <p className="font-display text-xl text-terracotta">상품을 불러오지 못했습니다</p>
          <p className="text-sm text-bark-soft mt-2">{error}</p>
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
    <div className="min-h-screen paper-bg pb-28">
      {/* 상단: 로고 + 장바구니 */}
      <header className="bg-leaf-700 leaf-pattern text-cream">
        <div className="max-w-2xl mx-auto px-4 pt-4 flex items-center justify-between">
          <Logo size="md" />
          <a
            href="/cart"
            aria-label={`장바구니 ${cartCount}개`}
            className="relative w-12 h-12 grid place-items-center rounded-full bg-white/15 active:bg-white/25"
          >
            <BasketIcon className="w-6 h-6" />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 bg-harvest text-bark text-xs font-extrabold rounded-full grid place-items-center ring-2 ring-leaf-700">
                {cartCount}
              </span>
            )}
          </a>
        </div>

        {/* 오늘의 수확 */}
        <div className="max-w-2xl mx-auto px-5 pt-6 pb-7">
          <span className="inline-flex items-center gap-1.5 bg-harvest text-bark text-xs font-extrabold px-3 py-1 rounded-full -rotate-1">
            <Sprout className="w-4 h-4" />
            {dateLabel}
          </span>
          <h1 className="font-display text-[2.6rem] leading-[1.1] mt-3">
            오늘의 수확
          </h1>
          <p className="text-leaf-100 mt-2 text-[0.95rem] leading-relaxed">
            오늘 아침 거둔 신선함을
            <br />
            직접 가지러 오세요.
          </p>

          <div className="flex flex-wrap gap-2 mt-5">
            <span className="inline-flex items-center gap-1.5 bg-white/12 border border-white/20 text-cream text-xs font-bold px-3 py-1.5 rounded-full">
              <PinIcon className="w-3.5 h-3.5" /> 픽업 전용
            </span>
            <span className="inline-flex items-center gap-1.5 bg-white/12 border border-white/20 text-cream text-xs font-bold px-3 py-1.5 rounded-full">
              <WalletIcon className="w-3.5 h-3.5" /> 현장 결제
            </span>
            {products.length > 0 && (
              <span className="inline-flex items-center gap-1.5 bg-white/12 border border-white/20 text-cream text-xs font-bold px-3 py-1.5 rounded-full">
                <CheckIcon className="w-3.5 h-3.5" /> 오늘 {products.length}가지
              </span>
            )}
          </div>
        </div>
        <Wave />
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-2">
        {products.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-24 h-24 mx-auto mb-5 rounded-full bg-leaf-100 grid place-items-center text-leaf-700">
              <Sprout className="w-14 h-14" />
            </div>
            <p className="font-display text-2xl text-leaf-700">오늘 준비된 상품이 없습니다</p>
            <p className="text-sm text-bark-soft mt-2">내일 신선한 상품으로 찾아올게요</p>
          </div>
        ) : (
          <>
            <div className="flex items-end justify-between mb-3 px-1">
              <h2 className="font-display text-2xl text-leaf-800">오늘 나온 농산물</h2>
              <p className="text-xs text-bark-soft font-semibold">매일 새로 수확해요</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {products.map((product, i) => {
                const isSoldOut = product.stock <= 0
                const isLow = !isSoldOut && product.stock <= 3

                return (
                  <div
                    key={product.id}
                    className="card overflow-hidden flex flex-col rise"
                    style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                  >
                    <div className="relative p-2 pb-0">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className={`w-full aspect-square object-cover rounded-[1.1rem] ${isSoldOut ? 'opacity-50 grayscale' : ''}`}
                        />
                      ) : (
                        <div className="w-full aspect-square rounded-[1.1rem] bg-sand grid place-items-center">
                          <span className="text-5xl">🍎</span>
                        </div>
                      )}
                      {isSoldOut && (
                        <div className="absolute inset-2 bottom-0 rounded-[1.1rem] bg-bark/35 grid place-items-center">
                          <span className="font-display text-lg bg-paper text-terracotta px-4 py-1 rounded-full -rotate-6 border-2 border-terracotta">
                            품절
                          </span>
                        </div>
                      )}
                      {isLow && (
                        <span className="absolute top-4 left-4 bg-terracotta text-white text-[0.7rem] font-extrabold px-2.5 py-1 rounded-full shadow">
                          {product.stock}개 남음
                        </span>
                      )}
                    </div>

                    <div className="p-3 pt-2.5 flex flex-col flex-1">
                      <h3 className="font-bold text-[0.95rem] leading-snug text-bark line-clamp-2 min-h-[2.6em]">
                        {product.name}
                      </h3>
                      <p className="font-display text-[1.35rem] text-leaf-700 mt-1 leading-none">
                        {product.price.toLocaleString()}
                        <span className="text-sm ml-0.5">원</span>
                      </p>
                      <p className={`text-xs mt-1 font-semibold ${isSoldOut ? 'text-terracotta' : 'text-bark-mute'}`}>
                        {isSoldOut ? '품절' : `재고 ${product.stock}개`}
                      </p>

                      <div className="mt-auto pt-3">
                        {isSoldOut ? (
                          <button
                            disabled
                            className="w-full py-2.5 rounded-full text-sm font-bold bg-sand text-bark-mute cursor-not-allowed"
                          >
                            품절
                          </button>
                        ) : (
                          <button
                            onClick={() => addToCart(product)}
                            className="w-full inline-flex items-center justify-center gap-1 py-2.5 rounded-full text-sm font-extrabold bg-leaf-700 text-cream shadow-[inset_0_-3px_0_rgba(0,0,0,0.18)] hover:bg-leaf-800 active:translate-y-px transition"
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
      </main>

      <footer className="max-w-2xl mx-auto text-center pt-12 pb-6 px-4">
        <Sprout className="w-9 h-9 mx-auto text-leaf-700" />
        <p className="font-display text-xl text-leaf-700 mt-1">프레시팜</p>
        <p className="text-xs text-bark-soft mt-1">오늘 수확한 신선한 농산물 · 픽업 전용 · 현장 결제</p>
        <a href="/order-lookup" className="btn-ghost text-sm mt-4">
          주문 내역 조회
        </a>
      </footer>

      {/* 하단 떠 있는 장바구니 바 */}
      {cartCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4 pt-6 bg-gradient-to-t from-cream via-cream/90 to-transparent pointer-events-none">
          <a
            href="/cart"
            className="btn-primary max-w-md mx-auto pointer-events-auto justify-between"
          >
            <span className="inline-flex items-center gap-2">
              <BasketIcon className="w-5 h-5" /> 장바구니 보기
            </span>
            <span className="bg-harvest text-bark text-sm font-extrabold min-w-7 h-7 px-2 rounded-full grid place-items-center">
              {cartCount}
            </span>
          </a>
        </div>
      )}
    </div>
  )
}
