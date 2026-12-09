'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase'
import { PageHeader } from '@/components/PageHeader'
import { ReceiptIcon, ClockIcon } from '@/components/Icons'

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-fill text-text-2',
  preparing: 'bg-accent-soft text-accent',
  ready: 'bg-accent text-white',
  completed: 'bg-fill text-text-3',
}

export default function OrderLookupPage() {
  const [orderNumber, setOrderNumber] = useState('')
  const [phone, setPhone] = useState('')
  const [orders, setOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!phone.trim() || !orderNumber.trim()) return

    setLoading(true)
    // 주문번호 + 연락처가 모두 맞는 주문만 보여줘요 (연락처만으로는 조회할 수 없어요)
    const { data } = await createClient().rpc('lookup_order', {
      p_order_number: orderNumber.trim(),
      p_phone: phone.trim(),
    })

    setOrders(data ? [data] : [])
    setSearched(true)
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-bg">
      <PageHeader title="주문 내역 조회" />

      <main className="container-narrow pt-6 pb-16 space-y-3">
        <form onSubmit={handleSearch} className="card p-5">
          <h2 className="text-headline font-semibold">주문번호로 조회</h2>
          <p className="mt-1 text-caption text-text-3">주문 완료 화면의 주문번호와 주문할 때 입력한 연락처를 입력해 주세요.</p>
          <div className="mt-5">
            <label htmlFor="lookup-order" className="field-label">주문번호</label>
            <input
              id="lookup-order"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="ORD-00000000"
              className="field num"
              autoCapitalize="characters"
              autoComplete="off"
              required
            />
          </div>
          <div className="mt-4">
            <label htmlFor="lookup-phone" className="field-label">연락처</label>
            <input
              id="lookup-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="010-0000-0000"
              className="field num"
              required
            />
          </div>
          <button type="submit" disabled={loading} className="btn btn-primary mt-4">
            {loading ? '조회 중...' : '조회하기'}
          </button>
        </form>

        {searched && (
          <div className="space-y-3">
            {orders.length === 0 ? (
              <div className="card py-12 px-6 text-center">
                <div className="mx-auto w-12 h-12 rounded-full bg-fill grid place-items-center text-text-3">
                  <ReceiptIcon className="w-6 h-6" strokeWidth={1.5} />
                </div>
                <p className="mt-3 text-headline font-semibold">주문 내역이 없습니다</p>
                <p className="mt-1 text-caption text-text-3">주문번호와 연락처를 다시 확인해 주세요</p>
              </div>
            ) : (
              orders.map((order) => (
                <article key={order.id} className="card p-5">
                  <div className="flex justify-between items-start gap-3">
                    <div className="min-w-0">
                      <p className="text-body font-semibold num">{order.order_number}</p>
                      <p className="mt-0.5 text-caption text-text-3 num">
                        {new Date(order.created_at).toLocaleString('ko-KR')}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 h-7 px-3 rounded-full text-caption leading-7 font-semibold ${
                        STATUS_STYLE[order.status] || 'bg-fill text-text-2'
                      }`}
                    >
                      {order.status === 'pending' ? '대기중' :
                       order.status === 'preparing' ? '준비중' :
                       order.status === 'ready' ? '픽업가능' :
                       order.status === 'completed' ? '완료' : order.status}
                    </span>
                  </div>

                  <ul className="mt-4 space-y-2 text-body">
                    {order.order_items?.map((item: any) => (
                      <li key={item.id} className="flex justify-between gap-3">
                        <span className="text-text-2 truncate">{item.product_name}</span>
                        <span className="text-text-3 num shrink-0">{item.quantity}개</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 pt-4 border-t border-line-soft flex justify-between items-center">
                    <span className="text-body text-text-3">합계</span>
                    <span className="text-headline font-bold num">{order.total_amount.toLocaleString()}원</span>
                  </div>

                  {order.pickup_time && (
                    <p className="mt-3 flex items-center gap-1.5 text-caption text-text-2">
                      <ClockIcon className="w-4 h-4 text-accent" /> 픽업 {order.pickup_time}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  )
}
