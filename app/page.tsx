'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { Product } from '@/types'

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
      <div className="min-h-screen bg-[#f7f5f2] flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-3">🌿</div>
          <div className="w-8 h-8 border-4 border-[#e5e0d8] border-t-[#2d5a3d] rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-[#5c4a3a]">신선한 상품을 준비하는 중...</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#f7f5f2] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl p-6 max-w-md w-full text-center border border-[#e5e0d8]">
          <p className="text-red-600 font-medium">상품을 불러오지 못했습니다</p>
          <p className="text-sm text-gray-500 mt-2">{error}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f7f5f2]">
      <header className="bg-[#2d5a3d] text-white">
        <div className="max-w-2xl mx-auto px-4 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center text-xl">
              🌿
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">프레시 팜</h1>
              <p className="text-sm text-[#c5d9cc] mt-0.5">Fresh Farm · 오늘 수확한 신선함</p>
            </div>
          </div>
          <a href="/cart" className="relative">
            <div className="text-2xl">🛒</div>
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </a>
        </div>
      </header>

      <div className="bg-[#eef4f0] border-b border-[#d4e4d9]">
        <div className="max-w-2xl mx-auto px-4 py-3 text-center">
          <p className="text-sm text-[#2d5a3d] font-medium">
            오늘 수확한 신선한 농산물을 판다
          </p>
        </div>
      </div>

      <main className="max-w-2xl mx-auto px-4 py-6">
        {products.length === 0 ? (
          <div className="text-center py-20">
            <div className="text-6xl mb-4">🌿</div>
            <p className="text-[#5c4a3a] text-lg font-medium">오늘 준비된 상품이 없습니다</p>
            <p className="text-sm text-gray-500 mt-2">내일 신선한 상품으로 찾아올게요</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {products.map((product) => {
              const isSoldOut = product.stock <= 0

              return (
                <div
                  key={product.id}
                  className="bg-white rounded-2xl overflow-hidden border border-[#e5e0d8] shadow-sm"
                >
                  <div className="relative">
                    {product.image_url ? (
                      <img
                        src={product.image_url}
                        alt={product.name}
                        className={`w-full h-36 object-cover ${isSoldOut ? 'opacity-60' : ''}`}
                      />
                    ) : (
                      <div className="w-full h-36 bg-[#f0ebe3] flex items-center justify-center">
                        <span className="text-4xl">🍎</span>
                      </div>
                    )}
                    {isSoldOut && (
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                        <span className="bg-white text-[#5c4a3a] px-3 py-1 rounded-full font-medium text-xs">
                          품절
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-3">
                    <h2 className="font-semibold text-sm text-[#3d3229] line-clamp-2">{product.name}</h2>
                    <p className="font-bold text-[#2d5a3d] mt-1">{product.price.toLocaleString()}원</p>
                    <p className={`text-xs mt-0.5 ${isSoldOut ? 'text-red-500' : 'text-gray-400'}`}>
                      {isSoldOut ? '품절' : `재고 ${product.stock}개`}
                    </p>

                    <div className="mt-2">
                      {isSoldOut ? (
                        <button
                          disabled
                          className="w-full text-center bg-gray-200 text-gray-500 py-2 rounded-lg text-sm font-medium cursor-not-allowed"
                        >
                          품절
                        </button>
                      ) : (
                        <button
                          onClick={() => addToCart(product)}
                          className="w-full text-center bg-[#2d5a3d] text-white py-2 rounded-lg text-sm font-medium hover:bg-[#234a32] transition-colors"
                        >
                          담기
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>

      <footer className="text-center py-8 text-sm text-gray-400">
        <div className="text-xl mb-1">🌿</div>
        프레시 팜 · 신선한 농산물을 판다
        <div className="mt-3">
          <a href="/order-lookup" className="text-[#2d5a3d] underline">
            주문 내역 조회
          </a>
        </div>
      </footer>
    </div>
  )
}