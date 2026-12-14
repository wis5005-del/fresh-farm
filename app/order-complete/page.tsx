'use client'

import Link from 'next/link'
import { useEffect, useState, Suspense } from 'react'
import { createClient } from '@/lib/supabase'
import { useSearchParams } from 'next/navigation'
import { BottomBar } from '@/components/BottomBar'
import { Wordmark } from '@/components/Brand'
import { CheckIcon, StoreIcon, CardIcon, ClockIcon } from '@/components/Icons'
import { mdKoLong } from '@/lib/pickup'
import { todayKST } from '@/lib/kst'

function Header() {
  return (
    <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-line-soft">
      <div className="container-narrow h-14 flex items-center">
        <Link href="/" aria-label="프레시팜 홈">
          <Wordmark />
        </Link>
      </div>
    </header>
  )
}

function Done({ orderNumber }: { orderNumber?: string | null }) {
  return (
    <section className="pt-10 pb-8 text-center">
      <div className="mx-auto w-16 h-16 rounded-full bg-accent grid place-items-center text-white fade-up">
        <CheckIcon className="w-8 h-8" strokeWidth={2.25} />
      </div>
      <h1 className="mt-5 text-display font-bold tracking-[-0.03em]">주문이 접수되었습니다</h1>
      <p className="mt-2 text-body text-text-3">주문해 주셔서 감사합니다.</p>
      {orderNumber && (
        <p className="mt-4 inline-flex items-center h-8 px-3.5 rounded-full bg-surface ring-1 ring-inset ring-line text-caption text-text-2">
          주문번호&nbsp;<span className="font-semibold text-text num">{orderNumber}</span>
        </p>
      )}
    </section>
  )
}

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

function OrderCompleteContent() {
  const searchParams = useSearchParams()
  const orderId = searchParams.get('orderId')
  const [order, setOrder] = useState<Receipt | null>(null)
  const [loading, setLoading] = useState(!!orderId)

  useEffect(() => {
    if (!orderId) return

    const supabase = createClient()
    // 주문 영수증: 연락처는 가려서 돌려주는 DB 함수
    supabase.rpc('order_receipt', { p_order_id: orderId }).then(({ data }) => {
      setOrder((data as Receipt | null) ?? null)
      setLoading(false)
    })
  }, [orderId])

  if (loading) {
    return (
      <div className="min-h-screen bg-bg">
        <Header />
        <div className="container-narrow pt-10 space-y-3">
          <div className="mx-auto w-16 h-16 rounded-full skeleton" />
          <div className="mx-auto h-6 w-48 rounded skeleton" />
          <div className="h-40 rounded-[16px] skeleton mt-8" />
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-bg">
        <Header />
        <main className="container-narrow pb-36">
          <Done />
        </main>
        <BottomBar>
          <Link href="/" className="btn btn-primary">
            상품 목록으로
          </Link>
        </BottomBar>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-bg">
      <Header />
      <main className="container-narrow pb-36 space-y-3">
        <Done orderNumber={order.order_number} />

        <section className="card">
          <h2 className="px-5 pt-5 text-headline font-semibold">주문 내역</h2>
          <ul className="px-5 py-3 space-y-2.5">
            {order.order_items?.map((item) => (
              <li key={item.id} className="flex justify-between gap-3 text-body">
                <span className="text-text-2 min-w-0 truncate">{item.product_name}</span>
                <span className="shrink-0 text-text-3 num">
                  {item.quantity}개 × {item.price.toLocaleString()}원
                </span>
              </li>
            ))}
          </ul>
          <div className="mx-5 h-px bg-line-soft" />
          <div className="px-5 py-5 flex justify-between items-center">
            <span className="text-body font-semibold">결제 예정 금액</span>
            <span className="text-title font-bold num">{order.total_amount.toLocaleString()}원</span>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="text-headline font-semibold">픽업 정보</h2>
          <dl className="mt-4 space-y-3 text-body">
            <div className="flex justify-between gap-4">
              <dt className="text-text-3">이름</dt>
              <dd className="font-medium">{order.customer_name}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-text-3">연락처</dt>
              <dd className="font-medium num">{order.customer_phone}</dd>
            </div>
            {order.pickup_date && (
              <div className="flex justify-between gap-4">
                <dt className="text-text-3">픽업 날짜</dt>
                <dd className="font-semibold text-accent num">
                  {order.pickup_date === todayKST() ? '오늘 · ' : ''}
                  {mdKoLong(order.pickup_date)}
                </dd>
              </div>
            )}
            {order.pickup_time && (
              <div className="flex justify-between gap-4">
                <dt className="text-text-3">픽업 시간</dt>
                <dd className="font-medium">{order.pickup_time}</dd>
              </div>
            )}
            {order.memo && (
              <div className="pt-3 border-t border-line-soft">
                <dt className="text-text-3">요청사항</dt>
                <dd className="mt-1 text-text-2">{order.memo}</dd>
              </div>
            )}
          </dl>
        </section>

        <section className="rounded-[16px] bg-fill px-5 py-4 space-y-2 text-caption text-text-2">
          <p className="flex items-center gap-2">
            <StoreIcon className="w-4 h-4 text-accent" /> 매장에 방문해 상품을 받아 가세요.
          </p>
          <p className="flex items-center gap-2">
            <ClockIcon className="w-4 h-4 text-accent" /> 픽업 시간에 맞춰 준비해 둘게요.
          </p>
          <p className="flex items-center gap-2">
            <CardIcon className="w-4 h-4 text-accent" /> 결제는 픽업할 때 매장에서 진행됩니다.
          </p>
        </section>
      </main>

      <BottomBar>
        <Link href="/" className="btn btn-primary">
          상품 목록으로
        </Link>
      </BottomBar>
    </div>
  )
}

export default function OrderCompletePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <OrderCompleteContent />
    </Suspense>
  )
}
