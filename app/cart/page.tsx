'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { PageHeader } from '@/components/PageHeader'
import { ProductImage } from '@/components/ProductImage'
import { BottomBar } from '@/components/BottomBar'
import { Sprout } from '@/components/Brand'
import { MinusIcon, PlusIcon, CloseIcon, InfoIcon } from '@/components/Icons'
import { EmptyState } from '@/components/EmptyState'
import { displayName } from '@/lib/brand'
import { todayKST } from '@/lib/kst'
import { cartPickupDate, mdKoLong, mdKoW, mdSlash, mdSlashW, readCart, writeCart, type CartItem } from '@/lib/pickup'

type Fresh = { id: string; price: number; stock: number; sale_date: string | null; name: string; image_url: string | null }

export default function CartPage() {
  const [cart, setCart] = useState<CartItem[]>([])
  const [notice, setNotice] = useState('')
  const [today, setToday] = useState('')
  const router = useRouter()

  // 장바구니는 브라우저 저장소에서 읽고, 판매일·가격·재고를 DB 값으로 맞춰요
  // (예전 장바구니엔 픽업 날짜가 없어서 여기서 채워요. 판매가 끝났거나 날짜가 섞인 상품은 빼고 알려 드려요)
  useEffect(() => {
    const t = todayKST()
    const saved = readCart()
    Promise.resolve().then(() => {
      setToday(t)
      setCart(saved)
    })
    if (saved.length === 0) return
    let alive = true
    createClient()
      .rpc('public_products_by_ids', { p_ids: saved.map((i) => i.id) })
      .then(({ data, error }) => {
        if (!alive || error || !Array.isArray(data)) return
        const byId = new Map((data as Fresh[]).map((p) => [p.id, p]))
        let ended = 0
        const synced: CartItem[] = []
        for (const it of saved) {
          const p = byId.get(it.id)
          if (!p || !p.sale_date || p.sale_date < t) {
            ended++
            continue
          }
          synced.push({ ...it, price: p.price, stock: p.stock, sale_date: p.sale_date, quantity: Math.max(1, Math.min(it.quantity, Math.max(1, p.stock))) })
        }
        const date = cartPickupDate(synced)
        const kept = date ? synced.filter((i) => i.sale_date === date) : synced
        const mixed = synced.length - kept.length
        const notes = [ended > 0 ? `판매가 끝난 상품 ${ended}개` : '', mixed > 0 ? `다른 픽업 날짜 상품 ${mixed}개` : ''].filter(Boolean)
        writeCart(kept)
        setCart(kept)
        if (notes.length) setNotice(`${notes.join(', ')}를 장바구니에서 뺐어요`)
      })
    return () => {
      alive = false
    }
  }, [])

  function save(updated: CartItem[]) {
    setCart(updated)
    writeCart(updated)
  }

  function updateQuantity(id: string, quantity: number) {
    save(cart.map((item) => (item.id === id ? { ...item, quantity: Math.max(1, item.stock > 0 ? Math.min(quantity, item.stock) : quantity) } : item)))
  }

  function removeItem(id: string) {
    save(cart.filter((item) => item.id !== id))
  }

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
  // 예전 장바구니(날짜 정보 없음)는 오늘 상품으로 봐요
  const pickup = cartPickupDate(cart) ?? (cart.length > 0 && today ? today : null)
  const isToday = !!pickup && pickup === today

  function goToCheckout() {
    if (cart.length === 0) return
    router.push('/checkout')
  }

  return (
    <div className="min-h-screen bg-bg">
      <PageHeader title="장바구니" />

      <main className={`container-narrow pt-5 ${cart.length > 0 ? 'pb-36' : 'pb-16'}`}>
        {cart.length === 0 ? (
          <>
            {notice && <p className="mb-3 px-1 text-caption text-text-3">{notice}</p>}
            <EmptyState
              kind="cart"
              title="장바구니가 비어 있어요"
              description="날짜별 신선 상품을 구경해 보세요"
              action={{ label: '오늘의 상품 보기', href: '/' }}
              className="mt-2"
            />
          </>
        ) : (
          <>
            {/* 픽업 날짜 카드 */}
            {pickup && (
              <section className="relative overflow-hidden rounded-[20px] bg-accent text-white px-5 pt-5 pb-[18px]" aria-label="픽업 날짜">
                <span className="absolute -right-6 -bottom-8 opacity-[0.14] pointer-events-none" aria-hidden="true">
                  <Sprout size={140} color="#FFFFFF" strokeWidth={1.5} />
                </span>
                <div className="relative flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] leading-4 font-semibold tracking-[0.14em] text-white/70">PICKUP DATE</p>
                    <p className="mt-1.5 text-[21px] leading-7 font-bold tracking-[-0.035em] num">
                      {isToday ? '오늘 · ' : ''}
                      {mdKoLong(pickup)} 픽업
                    </p>
                    <p className="mt-0.5 text-caption text-white/75">이 날짜에 매장에서 받아 가세요 · 현장 결제</p>
                  </div>
                  <a
                    href={`/?date=${pickup}`}
                    className="flex-none h-9 px-3.5 rounded-full bg-white/15 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.35)] text-caption leading-9 font-semibold text-white hover:bg-white/25"
                  >
                    날짜 변경
                  </a>
                </div>
              </section>
            )}

            {notice && (
              <p className="mt-3 px-1 text-caption text-text-3" role="status">
                {notice}
              </p>
            )}

            <section className="card mt-3">
              <div className="px-5 pt-5 pb-1 flex items-center justify-between gap-3">
                <h2 className="text-headline font-semibold flex items-center gap-2 min-w-0">
                  <span className="num truncate">{pickup ? `${mdSlashW(pickup)} 픽업 상품` : '담은 상품'}</span>
                  {pickup && (
                    <span className="flex-none h-[22px] px-2 rounded-full bg-[var(--mint)] text-[11px] leading-[22px] font-semibold text-accent">
                      {isToday ? '당일 픽업' : '미리 주문'}
                    </span>
                  )}
                </h2>
                <span className="text-caption text-text-3 num flex-none">{cart.length}개</span>
              </div>
              <ul className="divide-y divide-line-soft">
                {cart.map((item) => (
                  <li key={item.id} className="px-5 py-4 flex gap-4">
                    <ProductImage
                      src={item.image_url}
                      alt={displayName(item.name)}
                      name={item.name}
                      className="w-[72px] h-[72px] rounded-[12px] shrink-0"
                      iconClassName="w-6 h-6"
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-2">
                        <p className="flex-1 text-body font-medium line-clamp-2">{displayName(item.name)}</p>
                        <button
                          onClick={() => removeItem(item.id)}
                          aria-label={`${displayName(item.name)} 삭제`}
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
                            disabled={item.stock > 0 && item.quantity >= item.stock}
                            className="w-9 h-9 grid place-items-center rounded-full text-text-2 hover:bg-fill active:bg-fill-strong disabled:text-text-4 disabled:hover:bg-transparent transition-colors"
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

            <p className="mt-3 flex items-start gap-2 rounded-[14px] bg-surface px-4 py-3 shadow-[inset_0_0_0_1px_var(--line-soft)] text-caption text-text-2 break-keep">
              <InfoIcon className="w-4 h-4 mt-px flex-none text-text-3" />
              <span>
                <b className="font-semibold text-text">한 주문에는 한 가지 픽업 날짜만</b> 담을 수 있어요. 다른 날짜 상품은 따로 주문해 주세요.
              </span>
            </p>

            <section className="card mt-3 p-5">
              <dl className="space-y-3 text-body">
                <div className="flex justify-between">
                  <dt className="text-text-3">상품 금액</dt>
                  <dd className="font-medium num">{total.toLocaleString()}원</dd>
                </div>
                {pickup && (
                  <div className="flex justify-between">
                    <dt className="text-text-3">픽업 날짜</dt>
                    <dd className="font-medium num">{mdKoW(pickup)}</dd>
                  </div>
                )}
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

            <BottomBar>
              <button onClick={goToCheckout} className="btn btn-primary">
                <span className="num">{total.toLocaleString()}원</span>
                {pickup && <span className="num opacity-80">· {mdSlash(pickup)} 픽업</span>} 주문하기
              </button>
            </BottomBar>
          </>
        )}
      </main>
    </div>
  )
}
