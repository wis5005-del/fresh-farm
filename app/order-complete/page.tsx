'use client'

import Link from 'next/link'
import { useEffect, useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { dayOfMonth, mdSlashW, weekdayShort } from '@/lib/pickup'
import { todayKST } from '@/lib/kst'
import { ICheck, IArrow, Logo } from '@/components/v4/ui'

type Receipt = {
  id: string
  order_number: string | null
  customer_name: string
  customer_phone: string
  pickup_time: string | null
  memo: string | null
  status: string
  total_amount: number
  created_at: string
  /** 픽업 날짜 (YYYY-MM-DD) */
  pickup_date?: string | null
  order_items: { id: string; product_name: string; quantity: number; price: number }[]
}

function Header() {
  return (
    <header className="v-back">
      <div className="v-narrow v-back-in">
        <Logo />
      </div>
    </header>
  )
}

function Title() {
  return (
    <section className="pt-6">
      <span className="grid place-items-center w-[4.5rem] h-[4.5rem] rounded-full" style={{ boxShadow: 'inset 0 0 0 1.5px var(--c-accent)', color: 'var(--c-accent)' }} aria-hidden="true">
        <ICheck size={30} strokeWidth={1.8} />
      </span>
      <p className="v-ov mt-5">ORDER RECEIVED</p>
      <h1 className="v-disp text-[2rem] mt-1">
        주문이 <b>접수</b>됐어요
      </h1>
      <p className="mt-2 text-[0.9375rem]" style={{ color: 'var(--c-ink-2)' }}>
        픽업할 때 주문번호나 전화번호 뒷자리를 말해 주세요.
      </p>
    </section>
  )
}

function OrderCompleteContent() {
  const searchParams = useSearchParams()
  const orderId = searchParams.get('orderId')
  const [order, setOrder] = useState<Receipt | null>(null)
  const [loading, setLoading] = useState(!!orderId)
  const [nextDate, setNextDate] = useState<string | null>(null)

  useEffect(() => {
    if (!orderId) return
    const supabase = createClient()
    // 주문 영수증: 연락처는 가려서 돌려주는 DB 함수
    supabase.rpc('order_receipt', { p_order_id: orderId }).then(({ data }) => {
      setOrder((data as Receipt | null) ?? null)
      setLoading(false)
    })
  }, [orderId])

  // 다음 행동: 다른 날짜에 판매하는 상품이 있으면 그 날짜 미리 보기
  useEffect(() => {
    if (!order?.pickup_date) return
    createClient()
      .rpc('public_sale_date_counts')
      .then(({ data }) => {
        if (!Array.isArray(data)) return
        const rows = data as { sale_date: string; product_count: number }[]
        const next = rows.find((r) => r.product_count > 0 && r.sale_date > (order.pickup_date as string))
        setNextDate(next?.sale_date ?? null)
      })
  }, [order?.pickup_date])

  if (loading) {
    return (
      <div className="v4a">
        <Header />
        <div className="v-narrow pt-8" aria-hidden="true">
          <div className="v-sk rounded-full" style={{ width: '4.5rem', height: '4.5rem' }} />
          <div className="v-sk mt-6" style={{ height: '2rem', width: '60%' }} />
          <div className="v-sk mt-8" style={{ height: '10rem' }} />
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="v4a">
        <Header />
        <main className="v-narrow pb-16">
          <Title />
          <Link href="/" className="v-btn p mt-10">
            상품 목록으로
          </Link>
        </main>
      </div>
    )
  }

  const isToday = order.pickup_date === todayKST()

  return (
    <div className="v4a">
      <Header />
      <main className="v-narrow pb-16">
        <Title />

        <section className="mt-6 border-t" style={{ borderColor: 'var(--c-ink)' }} aria-label="주문 정보">
          <div className="flex items-end justify-between gap-3 py-4 border-b" style={{ borderColor: 'var(--c-line)' }}>
            <p className="v-ov" style={{ color: 'var(--c-ink-2)' }}>ORDER NO.</p>
            {order.order_number && (
              <p className="text-right font-extrabold tracking-[-0.03em] v-num break-all" style={{ color: 'var(--c-accent)', fontSize: order.order_number.length > 9 ? '1.75rem' : '2.75rem', lineHeight: 1.1 }}>
                {order.order_number}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 border-b" style={{ borderColor: 'var(--c-line)' }}>
            <div className="py-4 pr-4 border-r" style={{ borderColor: 'var(--c-line)' }}>
              <p className="v-ov">PICKUP</p>
              {order.pickup_date ? (
                <p className="mt-1 text-[1.125rem] font-bold v-num">
                  {mdSlashW(order.pickup_date)}
                  {isToday ? ' 오늘' : ''}
                </p>
              ) : (
                <p className="mt-1 text-[1.125rem] font-bold">매장 픽업</p>
              )}
              {order.pickup_time && <p className="text-[0.8125rem]" style={{ color: 'var(--c-ink-3)' }}>{order.pickup_time}</p>}
            </div>
            <div className="py-4 pl-4">
              <p className="v-ov">PAY IN STORE</p>
              <p className="mt-1 text-[1.125rem] font-bold v-num">{order.total_amount.toLocaleString()}원</p>
              <p className="text-[0.8125rem]" style={{ color: 'var(--c-ink-3)' }}>받을 때 매장에서</p>
            </div>
          </div>
          <ul>
            {order.order_items?.map((item) => (
              <li key={item.id} className="v-row" style={{ paddingBlock: '.875rem' }}>
                <div className="tx">
                  <p className="n">{item.product_name}</p>
                  <p className="s v-num">
                    {item.quantity}개 × {item.price.toLocaleString()}원
                  </p>
                </div>
                <span className="pr v-num">{(item.quantity * item.price).toLocaleString()}원</span>
              </li>
            ))}
          </ul>
          <div className="text-[0.875rem] py-3 border-t space-y-1" style={{ borderColor: 'var(--c-line)', color: 'var(--c-ink-2)' }}>
            <p>
              받는 분 <b className="font-semibold" style={{ color: 'var(--c-ink)' }}>{order.customer_name}</b> · <span className="v-num">{order.customer_phone}</span>
            </p>
            {order.memo && <p>요청 사항: {order.memo}</p>}
          </div>
        </section>

        <div className="mt-6">
          <Link href="/order-lookup" className="v-btn p">
            주문 내역 보기
          </Link>
          {nextDate ? (
            <Link href={'/?date=' + nextDate} className="v-ghost v-num">
              {dayOfMonth(nextDate)}일 ({weekdayShort(nextDate)}) 픽업 상품 미리 보기 <IArrow size={18} />
            </Link>
          ) : (
            <Link href="/" className="v-ghost">
              상품 더 보기 <IArrow size={18} />
            </Link>
          )}
        </div>
      </main>
    </div>
  )
}

export default function OrderCompletePage() {
  return (
    <Suspense fallback={<div className="v4a" />}>
      <OrderCompleteContent />
    </Suspense>
  )
}
