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
    <div className="min-h-screen bg-snow pb-32">
      <PageHeader title="장바구니" subtitle={cart.length > 0 ? `${cart.length}가지 담았어요` : '오늘의 수확 바구니'} />

      <main className="panel min-h-[70vh] px-4 pt-6">
        {cart.length === 0 ? (
          <div className="text-center py-16">
            <Sprout className="w-20 h-20 mx-auto text-ink" />
            <p className="h-title text-2xl mt-4">바구니가 비어 있어요</p>
            <p className="text-sm text-mute mt-1">오늘 수확한 농산물을 담아 보세요</p>
            <a href="/" className="btn-outline mt-6">
              상품 보러 가기
            </a>
          </div>
        ) : (
          <>
            <p className="eyebrow">Your basket</p>
            <h2 className="h-title text-[1.5rem] mb-3">담은 상품</h2>
            <div className="tile divide-y divide-line mb-5">
              {cart.map((item) => (
                <div key={item.id} className="p-3 flex gap-3">
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={item.name}
                      className="w-20 h-20 object-cover rounded-[2px] shrink-0 bg-[#efefef]"
                    />
                  ) : (
                    <div className="w-20 h-20 bg-[#efefef] rounded-[2px] grid place-items-center shrink-0">
                      <span className="text-3xl">🍎</span>
                    </div>
                  )}

                  <div className="flex-1 min-w-0 flex flex-col">
                    <div className="flex justify-between items-start gap-2">
                      <p className="font-bold text-ink leading-snug line-clamp-2 tracking-[-0.02em]">{item.name}</p>
                      <button
                        onClick={() => removeItem(item.id)}
                        aria-label={`${item.name} 삭제`}
                        className="shrink-0 -mr-1 -mt-1 w-8 h-8 grid place-items-center text-faint hover:text-wine"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                    <p className="text-xs text-mute mt-0.5">
                      개당 <span className="font-heading font-semibold">{item.price.toLocaleString()}</span>원
                    </p>

                    <div className="flex items-center justify-between mt-auto pt-2">
                      <div className="inline-flex items-center border border-[#cfcfcf] rounded-[2px]">
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          aria-label="수량 줄이기"
                          className="w-9 h-9 grid place-items-center text-ink active:bg-leaf-50"
                        >
                          <MinusIcon />
                        </button>
                        <span className="w-8 text-center font-heading font-bold border-x border-[#cfcfcf] leading-9">{item.quantity}</span>
                        <button
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          aria-label="수량 늘리기"
                          className="w-9 h-9 grid place-items-center text-ink active:bg-leaf-50"
                        >
                          <PlusIcon />
                        </button>
                      </div>
                      <p className="font-heading font-bold text-lg text-leaf-500">
                        {(item.price * item.quantity).toLocaleString()}
                        <span className="font-sans text-sm ml-0.5">원</span>
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="tile p-5 mb-5">
              <div className="flex justify-between items-baseline">
                <span className="font-bold text-ink">총액</span>
                <span className="font-heading font-extrabold text-3xl text-ink">
                  {total.toLocaleString()}
                  <span className="font-sans text-lg ml-0.5">원</span>
                </span>
              </div>
            </div>

            {/* 와인색 안내 띠 */}
            <div className="band bg-ink px-4 py-4 mb-4">
              <p className="font-heading font-bold tracking-[0.16em] text-[0.78rem] uppercase">Pickup &amp; pay on site</p>
              <p className="mt-1.5 text-[0.9rem] flex flex-col items-center gap-1">
                <span className="inline-flex items-center gap-1.5">
                  <PinIcon className="w-4 h-4" /> 픽업 전용이에요. 직접 방문해서 가져가 주세요.
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <WalletIcon className="w-4 h-4" /> 결제는 픽업할 때 현장에서 해요.
                </span>
              </p>
            </div>

            <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4 pt-6 bg-gradient-to-t from-white via-white/90 to-transparent pointer-events-none">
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
