'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

export default function CartPage() {
  const [cart, setCart] = useState<any[]>([])
  const router = useRouter()

  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem('cart') || '[]')
    setCart(saved)
  }, [])

  function updateQuantity(id: string, quantity: number) {
    const updated = cart.map((item) =>
      item.id === id ? { ...item, quantity: Math.max(1, quantity) } : item
    )
    setCart(updated)
    localStorage.setItem('cart', JSON.stringify(updated))
  }

  function removeItem(id: string) {
    const updated = cart.filter((item) => item.id !== id)
    setCart(updated)
    localStorage.setItem('cart', JSON.stringify(updated))
  }

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)

  function goToCheckout() {
    if (cart.length === 0) return
    router.push('/checkout')
  }

  return (
    <div className="min-h-screen bg-[#f7f5f2]">
      <header className="bg-[#2d5a3d] text-white">
        <div className="max-w-md mx-auto px-4 py-4 flex items-center gap-3">
          <a href="/" className="text-white/80 text-xl">←</a>
          <h1 className="text-lg font-bold">장바구니</h1>
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 py-6">
        {cart.length === 0 ? (
          <div className="text-center py-16">
            <div className="text-5xl mb-4">🛒</div>
            <p className="text-gray-500">장바구니가 비어 있습니다</p>
            <a href="/" className="text-[#2d5a3d] underline mt-4 inline-block">
              상품 보러 가기
            </a>
          </div>
        ) : (
          <>
            <div className="space-y-3 mb-6">
              {cart.map((item) => (
                <div key={item.id} className="bg-white rounded-2xl p-4 border border-[#e5e0d8] flex gap-3">
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="w-16 h-16 object-cover rounded-xl shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 bg-[#f0ebe3] rounded-xl flex items-center justify-center shrink-0">
                      <span className="text-2xl">🍎</span>
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <p className="font-medium text-[#3d3229] truncate">{item.name}</p>
                      <button
                        onClick={() => removeItem(item.id)}
                        className="text-sm text-red-500 shrink-0 ml-2"
                      >
                        삭제
                      </button>
                    </div>
                    <p className="text-sm text-gray-500 mt-0.5">{item.price.toLocaleString()}원</p>

                    <div className="flex items-center gap-3 mt-2">
                      <button
                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                        className="w-8 h-8 border border-[#e5e0d8] rounded-lg text-[#3d3229]"
                      >
                        -
                      </button>
                      <span className="w-6 text-center font-medium">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                        className="w-8 h-8 border border-[#e5e0d8] rounded-lg text-[#3d3229]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl p-5 border border-[#e5e0d8] mb-4">
              <div className="flex justify-between font-bold text-lg">
                <span className="text-[#3d3229]">총액</span>
                <span className="text-[#2d5a3d]">{total.toLocaleString()}원</span>
              </div>
            </div>

            <button
              onClick={goToCheckout}
              className="w-full bg-[#2d5a3d] text-white py-4 rounded-xl font-medium"
            >
              주문하기
            </button>
          </>
        )}
      </main>
    </div>
  )
}