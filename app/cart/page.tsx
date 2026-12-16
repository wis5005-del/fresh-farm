'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { Sprout } from '@/components/Brand'
import { displayName, specLine } from '@/lib/brand'
import { todayKST } from '@/lib/kst'
import { cartPickupDate, mdKoW, mdSlash, readCart, writeCart, type CartItem } from '@/lib/pickup'
import { fetchExtras, mdDot, readRecent, weekdayEn3, type ExtraMap } from '@/lib/v4a'
import { BackHeader, IClose, IMinus, IPlus, IStore, Photo } from '@/components/v4/ui'

type Fresh = { id: string; price: number; stock: number; sale_date: string | null; name: string; image_url: string | null; weight?: string | null; composition?: string | null }

export default function CartPage() {
  const [cart, setCart] = useState<CartItem[]>([])
  const [notice, setNotice] = useState('')
  const [today, setToday] = useState('')
  const [info, setInfo] = useState<Record<string, Fresh>>({})
  const [extras, setExtras] = useState<ExtraMap>({})
  const [recent, setRecent] = useState<Fresh[]>([])
  const [ready, setReady] = useState(false)
  const router = useRouter()

  // 장바구니는 브라우저 저장소에서 읽고, 판매일·가격·재고를 DB 값으로 맞춰요
  // (예전 장바구니엔 픽업 날짜가 없어서 여기서 채워요. 판매가 끝났거나 날짜가 섞인 상품은 빼고 알려 드려요)
  useEffect(() => {
    const t = todayKST()
    const saved = readCart()
    Promise.resolve().then(() => {
      setToday(t)
      setCart(saved)
      setReady(true)
    })
    let alive = true
    if (saved.length === 0) {
      // 빈 장바구니: 이 기기에서 최근 본 상품 (지금 판매 중인 것만)
      const ids = readRecent()
      if (ids.length > 0) {
        createClient()
          .rpc('public_products_by_ids', { p_ids: ids })
          .then(({ data }) => {
            if (!alive || !Array.isArray(data)) return
            const list = (data as Fresh[]).filter((p) => p.sale_date && p.sale_date >= t)
            setRecent(ids.map((id) => list.find((p) => p.id === id)).filter((p): p is Fresh => !!p).slice(0, 8))
          })
      }
      return () => {
        alive = false
      }
    }
    createClient()
      .rpc('public_products_by_ids', { p_ids: saved.map((i) => i.id) })
      .then(({ data, error }) => {
        if (!alive || error || !Array.isArray(data)) return
        const byId = new Map((data as Fresh[]).map((p) => [p.id, p]))
        setInfo(Object.fromEntries(byId))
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
        const notes = [ended > 0 ? '판매가 끝난 상품 ' + ended + '개' : '', mixed > 0 ? '다른 픽업 날짜 상품 ' + mixed + '개' : ''].filter(Boolean)
        writeCart(kept)
        setCart(kept)
        if (notes.length) setNotice(notes.join(', ') + '를 장바구니에서 뺐어요')
      })
    fetchExtras(saved.map((i) => i.id)).then((m) => {
      if (alive) setExtras(m)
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
  const origOf = (it: CartItem) => {
    const o = extras[it.id]?.original_price
    return o && o > it.price ? o : null
  }
  const listTotal = cart.reduce((sum, it) => sum + (origOf(it) ?? it.price) * it.quantity, 0)
  const discount = listTotal - total
  // 예전 장바구니(날짜 정보 없음)는 오늘 상품으로 봐요
  const pickup = cartPickupDate(cart) ?? (cart.length > 0 && today ? today : null)
  const isToday = !!pickup && pickup === today

  function goToCheckout() {
    if (cart.length === 0) return
    router.push('/checkout')
  }

  return (
    <div className="v4a">
      <BackHeader title="장바구니" />
      <main className="v-narrow pt-1" style={{ paddingBottom: cart.length > 0 ? '8.5rem' : '3rem' }}>
        {!ready ? null : cart.length === 0 ? (
          <>
            {notice && (
              <p className="mt-2 text-[0.8125rem]" style={{ color: 'var(--c-ink-3)' }} role="status">
                {notice}
              </p>
            )}
            <section className="v-empty" style={{ paddingTop: '4rem' }}>
              <div className="ring">
                <Sprout size={44} strokeWidth={1.5} />
              </div>
              <h2>장바구니가 비어 있어요</h2>
              <p>오늘 들어온 신선 상품을 담아 보세요</p>
              <div className="mt-6 flex justify-center">
                <Link href="/" className="v-btn p" style={{ maxWidth: '16rem' }}>
                  오늘 상품 보기
                </Link>
              </div>
            </section>
            {recent.length > 0 && (
              <section className="mt-8" aria-labelledby="recent-title">
                <p className="v-ov">RECENTLY VIEWED</p>
                <h2 id="recent-title" className="text-[1.25rem] font-bold tracking-[-0.03em]">
                  최근 본 상품
                </h2>
                <ul className="v-rail mt-3">
                  {recent.map((p) => (
                    <li key={p.id} className="v-mini">
                      <Link href={'/?date=' + p.sale_date} className="img block" aria-label={displayName(p.name) + ' 보러 가기'}>
                        <Photo src={p.image_url} alt="" compact />
                      </Link>
                      <p className="nm">{displayName(p.name)}</p>
                      <p className="v-price v-num">{p.price.toLocaleString()}원</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : (
          <>
            {/* 픽업 날짜 상자 */}
            {pickup && (
              <section className="v-box mt-2" aria-label="픽업 날짜">
                <p className="v-ov v-num">
                  PICKUP · {mdDot(pickup)} {weekdayEn3(pickup)}
                </p>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[1.375rem] font-bold tracking-[-0.03em] v-num">
                    {mdKoW(pickup)}
                    {isToday ? ' 오늘' : ''}
                  </p>
                  <Link href={'/?date=' + pickup} className="v-link flex-none" style={{ fontSize: '.9375rem' }}>
                    날짜 변경
                  </Link>
                </div>
                <p className="text-[0.8125rem]" style={{ color: 'var(--c-ink-3)' }}>
                  {isToday ? '당일 픽업' : '미리 주문'} · 한 주문 = 한 날짜
                </p>
              </section>
            )}

            {notice && (
              <p className="mt-3 px-1 text-[0.8125rem]" style={{ color: 'var(--c-ink-3)' }} role="status">
                {notice}
              </p>
            )}

            <section className="v-box mt-2" aria-label="담은 상품" style={{ paddingBlock: '.25rem' }}>
              <ul>
                {cart.map((item) => {
                  const name = displayName(item.name)
                  const f = info[item.id]
                  const spec = f ? specLine(f.weight, f.composition) : ''
                  const orig = origOf(item)
                  return (
                    <li key={item.id} className="v-row" style={{ alignItems: 'flex-start', paddingBlock: '1rem' }}>
                      <div className="th">
                        <Photo src={item.image_url} alt="" compact />
                      </div>
                      <div className="tx">
                        <div className="flex items-start gap-2">
                          <p className="n flex-1">{name}</p>
                          <button type="button" onClick={() => removeItem(item.id)} aria-label={name + ' 삭제'} className="v-ibtn -mt-2.5 -mr-2.5" style={{ color: 'var(--c-ink-2)' }}>
                            <IClose size={18} />
                          </button>
                        </div>
                        <p className="s v-num">{[spec, item.quantity + '개'].filter(Boolean).join(' · ')}</p>
                        <div className="mt-2 flex items-end justify-between gap-2 flex-wrap">
                          <div className="v-step" role="group" aria-label={name + ' 수량'}>
                            <button type="button" onClick={() => updateQuantity(item.id, item.quantity - 1)} aria-label="수량 줄이기" disabled={item.quantity <= 1}>
                              <IMinus size={18} />
                            </button>
                            <span className="v-num" aria-live="polite">{item.quantity}</span>
                            <button type="button" onClick={() => updateQuantity(item.id, item.quantity + 1)} aria-label="수량 늘리기" disabled={item.stock > 0 && item.quantity >= item.stock}>
                              <IPlus size={18} />
                            </button>
                          </div>
                          <div className="text-right ml-auto">
                            {orig && <p className="v-orig v-num">{(orig * item.quantity).toLocaleString()}원</p>}
                            <p className="pr v-num">{(item.price * item.quantity).toLocaleString()}원</p>
                          </div>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>

            <section className="v-box mt-2" aria-label="결제 예정 금액">
              <div className="v-sum">
                <span>상품 금액</span>
                <span className="v-num">{listTotal.toLocaleString()}원</span>
              </div>
              {discount > 0 && (
                <div className="v-sum">
                  <span>할인</span>
                  <span className="minus v-num">−{discount.toLocaleString()}원</span>
                </div>
              )}
              <div className="v-sum t">
                <span>결제 예정 금액</span>
                <span className="v-num" aria-live="polite">{total.toLocaleString()}원</span>
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-[0.8125rem]" style={{ color: 'var(--c-ink-2)' }}>
                <IStore size={16} /> 결제는 픽업할 때 매장에서 해요 (현장 결제)
              </p>
            </section>

            <div className="v-bottom">
              <div>
                <button type="button" onClick={goToCheckout} className="v-btn p v-num">
                  {total.toLocaleString()}원{pickup ? ' · ' + mdSlash(pickup) + ' 픽업' : ''} 주문하기
                </button>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
