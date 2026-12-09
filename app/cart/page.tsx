'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/PageHeader'
import { ProductImage } from '@/components/ProductImage'
import { BottomBar } from '@/components/BottomBar'
import { MinusIcon, PlusIcon, CloseIcon, BagIcon, StoreIcon, CardIcon } from '@/components/Icons'

type CartItem = { id: string; name: string; price: number; image_url: string | null; stock: number; quantity: number }

function readCart(): CartItem[] {
  try {
    return JSON.parse(localStorage.getItem('cart') || '[]')
  } catch {
    return []
  }
}

export default function CartPage() {
  const [cart, setCart] = useState<CartItem[]>([])
  const router = useRouter()

  // 장바구니는 브라우저 저장소에서 읽어요 (화면을 그린 뒤 한 번)
  useEffect(() => {
    Promise.resolve().then(() => setCart(readCart()))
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
    <div className="min-h-screen bg-bg">
      <PageHeader title="장바구니" />

      <main className={`container-narrow pt-6 ${cart.length > 0 ? 'pb-36' : 'pb-16'}`}>
        {cart.length === 0 ? (
          <div className="card py-16 px-6 text-center mt-2">
            <div className="mx-auto w-14 h-14 rounded-full bg-fill grid place-items-center text-text-3">
              <BagIcon className="w-7 h-7" strokeWidth={1.5} />
            </div>
            <p className="mt-4 text-headline font-semibold">장바구니가 비어 있습니다</p>
            <p className="mt-1 text-body text-text-3">오늘의 상품을 담아 보세요</p>
            <Link href="/" className="btn btn-secondary mt-6">
              상품 보러 가기
            </Link>
          </div>
        ) : (
          <>
            <section className="card">
              <div className="px-5 pt-5 pb-1 flex items-baseline justify-between">
                <h2 className="text-headline font-semibold">담은 상품</h2>
                <span className="text-caption text-text-3 num">{cart.length}개</span>
              </div>
              <ul className="divide-y divide-line-soft">
                {cart.map((item) => (
                  <li key={item.id} className="px-5 py-4 flex gap-4">
                    <ProductImage
                      src={item.image_url}
                      alt={item.name}
                      className="w-[72px] h-[72px] rounded-[12px] shrink-0"
                      iconClassName="w-6 h-6"
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-2">
                        <p className="flex-1 text-body font-medium line-clamp-2">{item.name}</p>
                        <button
                          onClick={() => removeItem(item.id)}
                          aria-label={`${item.name} 삭제`}
                          className="-mt-2 -mr-2.5 w-9 h-9 grid place-items-center rounded-full text-text-4 hover:text-text-2 hover:bg-fill transition-colors"
                        >
                          <CloseIcon className="w-[18px] h-[18px]" />
                        </button>
                      </div>
                      <p className="text-caption text-text-3 num">{item.price.toLocaleString()}원</p>

                      <div className="mt-3 flex items-center justify-between">
                        <div className="inline-flex items-center h-9 rounded-full ring-1 ring-inset ring-line bg-surface">
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            aria-label="수량 줄이기"
                            disabled={item.quantity <= 1}
                            className="w-9 h-9 grid place-items-center rounded-full text-text-2 hover:bg-fill active:bg-fill-strong disabled:text-text-4 disabled:hover:bg-transparent transition-colors"
                          >
                            <MinusIcon className="w-4 h-4" strokeWidth={2} />
                          </button>
                          <span className="w-7 text-center text-body font-semibold num">{item.quantity}</span>
                          <button
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            aria-label="수량 늘리기"
                            className="w-9 h-9 grid place-items-center rounded-full text-text-2 hover:bg-fill active:bg-fill-strong transition-colors"
                          >
                            <PlusIcon className="w-4 h-4" strokeWidth={2} />
                          </button>
                        </div>
                        <p className="text-body font-bold num">{(item.price * item.quantity).toLocaleString()}원</p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card mt-3 p-5">
              <dl className="space-y-3 text-body">
                <div className="flex justify-between">
                  <dt className="text-text-3">상품 금액</dt>
                  <dd className="font-medium num">{total.toLocaleString()}원</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-text-3">수령 방법</dt>
                  <dd className="font-medium">매장 픽업</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-text-3">결제 방법</dt>
                  <dd className="font-medium">현장 결제</dd>
                </div>
              </dl>
              <div className="my-4 h-px bg-line-soft" />
              <div className="flex justify-between items-center">
                <span className="text-body font-semibold">결제 예정 금액</span>
                <span className="text-title font-bold num">{total.toLocaleString()}원</span>
              </div>
            </section>

            <div className="mt-4 px-1 space-y-1.5 text-caption text-text-3">
              <p className="flex items-center gap-1.5">
                <StoreIcon className="w-4 h-4" /> 주문 후 매장에 방문해 상품을 받아 가세요.
              </p>
              <p className="flex items-center gap-1.5">
                <CardIcon className="w-4 h-4" /> 결제는 픽업할 때 매장에서 진행됩니다.
              </p>
            </div>

            <BottomBar>
              <button onClick={goToCheckout} className="btn btn-primary">
                <span className="num">{total.toLocaleString()}원</span> 주문하기
              </button>
            </BottomBar>
          </>
        )}
      </main>
    </div>
  )
}
