'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { checkoutKey, placeOrder } from '@/lib/orders'
import { displayName } from '@/lib/brand'
import { todayKST } from '@/lib/kst'
import { cartPickupDate, dayOfMonth, mdSlashW, readCart, weekdayShort, writeCart, type CartItem } from '@/lib/pickup'
import { formatPhone } from '@/lib/v4a'
import { BackHeader, IAlert, IChevron, IPlus, IStore, Photo } from '@/components/v4/ui'

type Field = 'name' | 'phone'
type Errors = Partial<Record<Field, string>>

/** 서버 오류를 원인별 한국어 안내로 (재고 부족 / 날짜 바뀜 / 연결) */
function serverMessage(code: string | undefined, fallback: string): string {
  switch (code) {
    case 'out_of_stock':
      return '남은 수량보다 많이 담긴 상품이 있어요. 장바구니에서 수량을 바꿔 주세요.' + (fallback.includes(':') ? ' (' + fallback.split(':').slice(1).join(':').trim() + ')' : '')
    case 'mixed_sale_dates':
    case 'not_on_sale_today':
      return '장바구니 날짜가 바뀌었어요. 장바구니를 다시 확인해 주세요.'
    case 'product_unavailable':
    case 'product_not_published':
      return '지금 주문할 수 없는 상품이 있어요. 장바구니를 다시 확인해 주세요.'
    case 'invalid_phone':
      return '휴대폰 번호를 다시 확인해 주세요.'
    case 'invalid_name':
      return '이름을 다시 확인해 주세요. (1~40자)'
    case 'empty':
    case 'unknown':
    case undefined:
      return '연결이 불안정해요. 잠시 후 다시 눌러 주세요.'
    default:
      return fallback
  }
}

export default function CheckoutPage() {
  const [cart, setCart] = useState<CartItem[]>([])
  const [loading, setLoading] = useState(false)
  const [today, setToday] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [pickupTime, setPickupTime] = useState('')
  const [memo, setMemo] = useState('')
  const [memoOpen, setMemoOpen] = useState(false)
  const [itemsOpen, setItemsOpen] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [submitted, setSubmitted] = useState(false)
  const [serverError, setServerError] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const summaryRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  useEffect(() => {
    const saved = readCart()
    if (saved.length === 0) {
      router.push('/cart')
      return
    }
    Promise.resolve().then(() => {
      setToday(todayKST())
      setCart(saved)
    })
  }, [router])

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
  // 한 주문 = 픽업 날짜 하나 (예전 장바구니처럼 날짜 정보가 없으면 오늘)
  const pickup = cartPickupDate(cart) ?? (cart.length > 0 && today ? today : null)
  const isToday = !!pickup && pickup === today
  const digits = phone.replace(/\D/g, '')

  function validate(n = name, p = phone): Errors {
    const e: Errors = {}
    const nm = n.trim()
    if (!nm) e.name = '이름을 입력해 주세요'
    else if (nm.length > 40) e.name = '이름은 40자까지 쓸 수 있어요'
    const d = p.replace(/\D/g, '')
    if (!d) e.phone = '휴대폰 번호를 입력해 주세요'
    else if (d.length < 10 || d.length > 11) e.phone = '휴대폰 번호 10~11자리를 입력해 주세요'
    else if (!d.startsWith('0')) e.phone = '휴대폰 번호를 다시 확인해 주세요'
    return e
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (loading) return
    setSubmitted(true)
    setServerError('')
    const errs = validate()
    setErrors(errs)
    if (errs.name || errs.phone) {
      // 첫 오류 칸으로 포커스
      requestAnimationFrame(() => (errs.name ? nameRef : phoneRef).current?.focus())
      return
    }
    setLoading(true)
    const items = cart.map((item) => ({ product_id: item.id, quantity: item.quantity }))
    const res = await placeOrder(createClient(), {
      name: name.trim(),
      phone: formatPhone(phone),
      items,
      pickupTime: pickupTime.trim(),
      memo: memo.trim(),
      idempotencyKey: checkoutKey(items, phone),
    })
    if (!res.ok) {
      setServerError(serverMessage(res.code, res.message))
      setLoading(false)
      requestAnimationFrame(() => summaryRef.current?.focus())
      return
    }
    const order = { id: res.order.order_id }
    writeCart([])
    setLoading(false)
    router.push('/order-complete?orderId=' + order.id)
  }

  const errCount = submitted ? Object.values(errors).filter(Boolean).length : 0
  const first = cart[0]

  return (
    <div className="v4a">
      <BackHeader title="주문하기" href="/cart" />
      <form onSubmit={handleSubmit} noValidate className="v-narrow pt-1" style={{ paddingBottom: '10rem' }}>
        <div ref={summaryRef} tabIndex={-1} className="outline-none">
          {errCount > 0 && (
            <div className="v-errsum mt-2" role="alert">
              <IAlert size={20} />
              <span>입력 내용 {errCount}곳을 확인해 주세요</span>
            </div>
          )}
          {serverError && (
            <div className="v-errsum mt-2" role="alert">
              <IAlert size={20} />
              <span>{serverError}</span>
            </div>
          )}
        </div>

        {/* 주문 요약 (펼치면 상품 목록) */}
        {pickup && (
          <section className="v-box mt-2" style={{ padding: 0 }}>
            <button
              type="button"
              className="w-full flex items-center gap-3 text-left"
              style={{ padding: '.875rem 1rem', minHeight: '4.5rem' }}
              aria-expanded={itemsOpen}
              aria-controls="checkout-items"
              onClick={() => setItemsOpen((v) => !v)}
            >
              <span className="grid place-items-center flex-none text-white" style={{ width: '3rem', height: '3.25rem', background: 'var(--c-forest)', borderRadius: 'var(--r-sm)', lineHeight: 1.1 }} aria-hidden="true">
                <span className="text-center">
                  <b className="block text-[1.25rem] font-extrabold v-num">{dayOfMonth(pickup)}</b>
                  <small className="text-[0.75rem] font-bold" style={{ color: 'var(--c-mint)' }}>{weekdayShort(pickup)}</small>
                </span>
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[1rem] font-bold tracking-[-0.02em] v-num">
                  {mdSlashW(pickup)} {isToday ? '오늘 픽업' : '픽업 · 미리 주문'}
                </span>
                <span className="block text-[0.8125rem] truncate v-num" style={{ color: 'var(--c-ink-3)' }}>
                  {first ? displayName(first.name) + (cart.length > 1 ? ' 외 ' + (cart.length - 1) + '개' : '') : ''} · {total.toLocaleString()}원
                </span>
              </span>
              <IChevron open={itemsOpen} />
              <span className="v-sr">{itemsOpen ? '상품 목록 접기' : '상품 목록 펼치기'}</span>
            </button>
            {itemsOpen && (
              <ul id="checkout-items" className="px-4 pb-2 border-t" style={{ borderColor: 'var(--c-line)' }}>
                {cart.map((item) => (
                  <li key={item.id} className="v-row">
                    <div className="th" style={{ width: '3rem', height: '3rem' }}>
                      <Photo src={item.image_url} alt="" compact />
                    </div>
                    <div className="tx">
                      <p className="n">{displayName(item.name)}</p>
                      <p className="s v-num">{item.quantity}개</p>
                    </div>
                    <span className="pr v-num">{(item.price * item.quantity).toLocaleString()}원</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="v-box mt-2" style={{ padding: '1.125rem 1rem 1rem' }} aria-label="받는 분 정보">
          <div className="v-fld">
            <label htmlFor="name">이름</label>
            <input
              ref={nameRef}
              id="name"
              name="name"
              autoComplete="name"
              className="v-in"
              placeholder="받는 분 이름"
              value={name}
              maxLength={60}
              onChange={(e) => {
                setName(e.target.value)
                if (submitted) setErrors(validate(e.target.value, phone))
              }}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'name-err' : undefined}
            />
            {errors.name && (
              <p id="name-err" className="v-emsg">
                <IAlert /> {errors.name}
              </p>
            )}
          </div>
          <div className="v-fld">
            <label htmlFor="phone">
              휴대폰 번호 <small className="v-num" aria-hidden="true">{digits.length}/11</small>
            </label>
            <input
              ref={phoneRef}
              id="phone"
              name="phone"
              autoComplete="tel"
              inputMode="numeric"
              className="v-in v-num"
              placeholder="010-0000-0000"
              value={phone}
              onChange={(e) => {
                const v = formatPhone(e.target.value)
                setPhone(v)
                if (submitted) setErrors(validate(name, v))
              }}
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? 'phone-err' : 'phone-help'}
            />
            {errors.phone ? (
              <p id="phone-err" className="v-emsg">
                <IAlert /> {errors.phone}
              </p>
            ) : (
              <p id="phone-help" className="v-help">주문 확인과 조회에 써요</p>
            )}
          </div>
          <div className="v-fld">
            <label htmlFor="pickupTime">
              픽업 예정 시간 <small>선택</small>
            </label>
            <input id="pickupTime" name="pickupTime" className="v-in" placeholder="예: 오후 5시쯤" value={pickupTime} maxLength={60} onChange={(e) => setPickupTime(e.target.value)} />
          </div>
          {memoOpen ? (
            <div className="v-fld">
              <label htmlFor="memo">
                요청 사항 <small>선택</small>
              </label>
              <textarea id="memo" name="memo" className="v-in" rows={3} placeholder="요청 사항이 있으면 적어 주세요" value={memo} maxLength={300} onChange={(e) => setMemo(e.target.value)} autoFocus />
            </div>
          ) : (
            <button type="button" className="v-link mt-2" onClick={() => setMemoOpen(true)} aria-expanded={false}>
              <IPlus size={16} /> 요청 사항 추가 (선택)
            </button>
          )}
        </section>

        <div className="v-bottom">
          <div>
            <p className="v-paynote">
              <IStore size={16} /> 지금은 결제되지 않아요 · 픽업할 때 매장에서 결제
            </p>
            <button type="submit" disabled={loading || cart.length === 0} className="v-btn p v-num" aria-busy={loading}>
              {loading ? '주문 접수 중…' : total.toLocaleString() + '원 주문 접수하기'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
