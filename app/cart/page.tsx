'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/PageHeader'
import { Sprout } from '@/components/Logo'
import { MinusIcon, PlusIcon, TrashIcon, PinIcon, WalletIcon } from '@/components/Icons'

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
    <div className="min-h-screen paper-bg pb-32">
      <PageHeader title="장바구니" subtitle={cart.length > 0 ? `${cart.length}가지 담았어요` : '오늘의 수확 바구니'} />

      <main className="max-w-md mx-auto px-4 pt-3">
        {cart.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-24 h-24 mx-auto mb-5 rounded-full bg-leaf-100 grid place-items-center text-leaf-700">
              <Sprout className="w-14 h-14" />
            </div>
            <p className="font-display text-2xl text-leaf-700">바구니가 비어 있어요</p>
            <p className="text-sm text-bark-soft mt-1">오늘 수확한 농산물을 담아 보세요</p>
            <a href="/" className="btn-ghost mt-6">
              상품 보러 가기
            </a>
          </div>
        ) : (
          <>
            <div className="space-y-3 mb-5">
              {cart.map((item) => (
                <div key={item.id} className="card p-3 flex gap-3">
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="w-20 h-20 object-cover rounded-2xl shrink-0 border border-line"
                    />
                  ) : (
                    <div className="w-20 h-20 bg-sand rounded-2xl grid place-items-center shrink-0">
                      <span className="text-3xl">🍎</span>
                    </div>
                  )}

                  <div className="flex-1 min-w-0 flex flex-col">
                    <div className="flex justify-between items-start gap-2">
                      <p className="font-bold text-bark leading-snug line-clamp-2">{item.name}</p>
                      <button
                        onClick={() => removeItem(item.id)}
                        aria-label={`${item.name} 삭제`}
                        className="shrink-0 -mr-1 -mt-1 w-8 h-8 grid place-items-center rounded-full text-bark-mute hover:text-terracotta hover:bg-terracotta-soft"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                    <p className="text-xs text-bark-soft mt-0.5">개당 {item.price.toLocaleString()}원</p>

                    <div className="flex items-center justify-between mt-auto pt-2">
                      <div className="inline-flex items-center bg-cream border-[1.5px] border-line rounded-full">
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          aria-label="수량 줄이기"
                          className="w-9 h-9 grid place-items-center text-leaf-700 rounded-full active:bg-leaf-100"
                        >
                          <MinusIcon />
                        </button>
                        <span className="w-7 text-center font-extrabold">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          aria-label="수량 늘리기"
                          className="w-9 h-9 grid place-items-center text-leaf-700 rounded-full active:bg-leaf-100"
                        >
                          <PlusIcon />
                        </button>
                      </div>
                      <p className="font-display text-lg text-leaf-700">
                        {(item.price * item.quantity).toLocaleString()}원
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="card p-5 mb-4">
              <div className="flex justify-between items-baseline">
                <span className="font-bold text-bark-soft">총액</span>
                <span className="font-display text-3xl text-leaf-700">{total.toLocaleString()}원</span>
              </div>
              <hr className="ticket-divider my-3" />
              <ul className="text-xs text-bark-soft space-y-1.5">
                <li className="flex items-center gap-2">
                  <PinIcon className="w-3.5 h-3.5 text-leaf-600" /> 픽업 전용이에요. 직접 방문해서 가져가 주세요.
                </li>
                <li className="flex items-center gap-2">
                  <WalletIcon className="w-3.5 h-3.5 text-leaf-600" /> 결제는 픽업할 때 현장에서 해요.
                </li>
              </ul>
            </div>

            <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4 pt-6 bg-gradient-to-t from-cream via-cream/90 to-transparent pointer-events-none">
              <button onClick={goToCheckout} className="btn-primary max-w-md mx-auto pointer-events-auto">
                주문하기 · {total.toLocaleString()}원
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
