'use client'

import { useEffect, useState, Suspense } from 'react'
import { createClient } from '@/lib/supabase'
import { useSearchParams } from 'next/navigation'
import { Sprout } from '@/components/Logo'
import { Wave } from '@/components/Wave'
import { PinIcon, WalletIcon, ClockIcon } from '@/components/Icons'

function Celebrate({ orderNumber }: { orderNumber?: string | null }) {
  return (
    <div className="bg-leaf-700 leaf-pattern text-cream text-center">
      <div className="max-w-md mx-auto px-6 pt-10 pb-6">
        <div className="w-24 h-24 mx-auto rounded-full bg-cream grid place-items-center text-leaf-700 ring-8 ring-white/15">
          <Sprout className="w-16 h-16 sway" />
        </div>
        <h1 className="font-display text-[2rem] leading-tight mt-5">주문이 접수되었습니다</h1>
        <p className="text-leaf-100 text-sm mt-1.5">주문해 주셔서 감사합니다. 곧 준비해 둘게요!</p>
        {orderNumber && (
          <span className="inline-block mt-4 bg-harvest text-bark text-sm font-extrabold px-4 py-1.5 rounded-full -rotate-1">
            주문번호 {orderNumber}
          </span>
        )}
      </div>
      <Wave />
    </div>
  )
}

function OrderCompleteContent() {
  const searchParams = useSearchParams()
  const orderId = searchParams.get('orderId')
  const [order, setOrder] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!orderId) {
      setLoading(false)
      return
    }

    const supabase = createClient()
    supabase
      .from('orders')
      .select(`*, order_items(*)`)
      .eq('id', orderId)
      .single()
      .then(({ data }) => {
        setOrder(data)
        setLoading(false)
      })
  }, [orderId])

  if (loading) {
    return (
      <div className="min-h-screen paper-bg flex items-center justify-center">
        <div className="text-center">
          <Sprout className="w-12 h-12 mx-auto text-leaf-700 sway" />
          <p className="font-display text-xl text-leaf-700 mt-2">주문 정보를 불러오는 중...</p>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen paper-bg">
        <Celebrate />
        <div className="max-w-md mx-auto px-4 pt-2">
          <a href="/" className="btn-primary">
            상품 목록으로
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen paper-bg pb-10">
      <Celebrate orderNumber={order.order_number} />

      <div className="max-w-md mx-auto px-4 pt-2">
        <div className="card p-5 mb-4">
          <h2 className="font-display text-xl text-leaf-800 mb-3">주문 내역</h2>
          {order.order_items?.map((item: any) => (
            <div key={item.id} className="flex justify-between gap-3 py-1.5 text-sm">
              <span className="font-semibold">{item.product_name}</span>
              <span className="text-bark-soft shrink-0">
                {item.quantity}개 × {item.price.toLocaleString()}원
              </span>
            </div>
          ))}
          <hr className="ticket-divider my-3" />
          <div className="flex justify-between items-baseline">
            <span className="font-bold text-bark-soft">총액</span>
            <span className="font-display text-3xl text-leaf-700">{order.total_amount.toLocaleString()}원</span>
          </div>
        </div>

        <div className="card p-5 mb-4 text-sm space-y-2.5">
          <div className="flex justify-between">
            <span className="text-bark-soft">이름</span>
            <span className="font-semibold">{order.customer_name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-bark-soft">연락처</span>
            <span className="font-semibold">{order.customer_phone}</span>
          </div>
          {order.pickup_time && (
            <div className="flex justify-between">
              <span className="text-bark-soft">픽업 시간</span>
              <span className="font-semibold">{order.pickup_time}</span>
            </div>
          )}
          {order.memo && (
            <div className="pt-2.5 border-t border-dashed border-line">
              <p className="text-bark-soft">요청사항</p>
              <p className="mt-1 font-medium">{order.memo}</p>
            </div>
          )}
        </div>

        <div className="rounded-3xl bg-harvest-soft border-[1.5px] border-harvest/50 p-4 mb-6 text-sm text-bark space-y-2">
          <p className="flex items-center gap-2 font-bold">
            <PinIcon className="w-4 h-4 text-terracotta" /> 픽업 전용이에요
          </p>
          <p className="flex items-center gap-2 text-bark-soft">
            <ClockIcon className="w-4 h-4 text-terracotta" /> 정해진 시간에 방문해 주세요
          </p>
          <p className="flex items-center gap-2 text-bark-soft">
            <WalletIcon className="w-4 h-4 text-terracotta" /> 결제는 픽업할 때 현장에서 해요
          </p>
        </div>

        <a href="/" className="btn-primary">
          상품 목록으로
        </a>
      </div>
    </div>
  )
}

export default function OrderCompletePage() {
  return (
    <Suspense fallback={<div className="p-6 text-center text-leaf-700 font-display text-xl">로딩 중...</div>}>
      <OrderCompleteContent />
    </Suspense>
  )
}
