'use client'

import { useEffect, useState, Suspense } from 'react'
import { createClient } from '@/lib/supabase'
import { useSearchParams } from 'next/navigation'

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
      <div className="min-h-screen bg-[#f7f5f2] flex items-center justify-center">
        <p className="text-[#5c4a3a]">주문 정보를 불러오는 중...</p>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-[#f7f5f2] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl p-8 text-center max-w-md w-full border border-[#e5e0d8]">
          <div className="text-5xl mb-4">🌿</div>
          <h1 className="text-2xl font-bold text-[#2d5a3d] mb-2">주문이 접수되었습니다</h1>
          <p className="text-gray-600 mb-6">주문해 주셔서 감사합니다.</p>
          <a
            href="/"
            className="inline-block bg-[#2d5a3d] text-white px-8 py-3.5 rounded-xl font-medium"
          >
            상품 목록으로
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f7f5f2] p-6">
      <div className="max-w-md mx-auto">
        <div className="bg-white rounded-2xl p-6 text-center border border-[#e5e0d8] mb-4">
          <div className="text-5xl mb-3">🌿</div>
          <h1 className="text-2xl font-bold text-[#2d5a3d]">주문이 접수되었습니다</h1>
          <p className="text-sm text-gray-500 mt-1">주문번호: {order.order_number}</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#e5e0d8] mb-4">
          <h2 className="font-medium text-[#3d3229] mb-3">주문 내역</h2>
          {order.order_items?.map((item: any) => (
            <div key={item.id} className="flex justify-between py-2 text-sm">
              <span>{item.product_name}</span>
              <span>{item.quantity}개 × {item.price.toLocaleString()}원</span>
            </div>
          ))}
          <div className="border-t mt-3 pt-3 flex justify-between font-bold">
            <span>총액</span>
            <span className="text-[#2d5a3d]">{order.total_amount.toLocaleString()}원</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-[#e5e0d8] mb-6 text-sm space-y-2">
          <div className="flex justify-between">
            <span className="text-gray-500">이름</span>
            <span>{order.customer_name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">연락처</span>
            <span>{order.customer_phone}</span>
          </div>
          {order.pickup_time && (
            <div className="flex justify-between">
              <span className="text-gray-500">픽업 시간</span>
              <span>{order.pickup_time}</span>
            </div>
          )}
          {order.memo && (
            <div className="pt-2 border-t">
              <p className="text-gray-500">요청사항</p>
              <p className="mt-1">{order.memo}</p>
            </div>
          )}
        </div>

        <a
          href="/"
          className="block w-full text-center bg-[#2d5a3d] text-white py-3.5 rounded-xl font-medium"
        >
          상품 목록으로
        </a>
      </div>
    </div>
  )
}

export default function OrderCompletePage() {
  return (
    <Suspense fallback={<div className="p-6 text-center">로딩 중...</div>}>
      <OrderCompleteContent />
    </Suspense>
  )
}