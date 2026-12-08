'use client'

import { useEffect, useState, Suspense } from 'react'
import { createClient } from '@/lib/supabase'
import { useSearchParams } from 'next/navigation'
import { Sprout } from '@/components/Logo'
import { PinIcon, WalletIcon, ClockIcon } from '@/components/Icons'

function Celebrate({ orderNumber }: { orderNumber?: string | null }) {
  return (
    <div className="bg-ink text-white text-center border-b-[3px] border-leaf-500">
      <div className="max-w-md mx-auto px-6 pt-10 pb-9">
        <Sprout className="w-20 h-20 mx-auto sway text-white" />
        <p className="eyebrow !text-sun mt-4">Order received</p>
        <h1 className="font-extrabold text-[2rem] leading-tight tracking-[-0.04em] mt-1">주문이 접수되었습니다</h1>
        <p className="text-faint text-sm mt-2">주문해 주셔서 감사합니다. 곧 준비해 둘게요!</p>
        {orderNumber && (
          <span className="inline-block mt-5 border border-white/80 shadow-[3px_3px_0_rgba(255,255,255,0.85)] px-4 py-2 text-sm font-heading font-bold tracking-wide">
            {orderNumber}
          </span>
        )}
      </div>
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
      <div className="min-h-screen bg-ink flex items-center justify-center">
        <div className="text-center text-white">
          <Sprout className="w-14 h-14 mx-auto sway" />
          <p className="font-extrabold text-lg mt-2">주문 정보를 불러오는 중...</p>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-snow">
        <Celebrate />
        <div className="panel px-4 pt-6 pb-10">
          <a href="/" className="btn-primary">
            상품 목록으로
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-snow pb-10">
      <Celebrate orderNumber={order.order_number} />

      <div className="band px-4 py-4">
        <p className="font-heading font-bold tracking-[0.16em] text-[0.78rem] uppercase">Pickup only</p>
        <div className="mt-1.5 text-[0.9rem] flex flex-col items-center gap-1">
          <span className="inline-flex items-center gap-1.5">
            <PinIcon className="w-4 h-4" /> 픽업 전용이에요
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ClockIcon className="w-4 h-4" /> 정해진 시간에 방문해 주세요
          </span>
          <span className="inline-flex items-center gap-1.5">
            <WalletIcon className="w-4 h-4" /> 결제는 픽업할 때 현장에서 해요
          </span>
        </div>
      </div>

      <div className="panel px-4 pt-6 pb-4">
        <p className="eyebrow">Your order</p>
        <h2 className="h-title text-[1.5rem] mb-3">주문 내역</h2>
        <div className="tile p-5 mb-4">
          {order.order_items?.map((item: any) => (
            <div key={item.id} className="flex justify-between gap-3 py-1.5 text-sm">
              <span className="font-bold text-ink">{item.product_name}</span>
              <span className="text-mute shrink-0 font-heading">
                {item.quantity}개 × {item.price.toLocaleString()}원
              </span>
            </div>
          ))}
          <hr className="border-line my-3" />
          <div className="flex justify-between items-baseline">
            <span className="font-bold text-ink">총액</span>
            <span className="font-heading font-extrabold text-3xl text-ink">
              {order.total_amount.toLocaleString()}
              <span className="font-sans text-lg ml-0.5">원</span>
            </span>
          </div>
        </div>

        <div className="tile p-5 mb-6 text-sm space-y-2.5">
          <div className="flex justify-between">
            <span className="text-mute">이름</span>
            <span className="font-bold text-ink">{order.customer_name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-mute">연락처</span>
            <span className="font-bold text-ink">{order.customer_phone}</span>
          </div>
          {order.pickup_time && (
            <div className="flex justify-between">
              <span className="text-mute">픽업 시간</span>
              <span className="font-bold text-ink">{order.pickup_time}</span>
            </div>
          )}
          {order.memo && (
            <div className="pt-2.5 border-t border-line">
              <p className="text-mute">요청사항</p>
              <p className="mt-1 font-medium">{order.memo}</p>
            </div>
          )}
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
    <Suspense fallback={<div className="p-6 text-center text-ink font-extrabold text-lg">로딩 중...</div>}>
      <OrderCompleteContent />
    </Suspense>
  )
}
