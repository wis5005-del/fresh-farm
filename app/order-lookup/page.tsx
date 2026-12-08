'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase'
import { PageHeader } from '@/components/PageHeader'
import { SearchIcon, PinIcon } from '@/components/Icons'

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-sun-soft text-[#7a5d00]',
  preparing: 'bg-leaf-100 text-leaf-700',
  ready: 'bg-leaf-500 text-white',
  completed: 'bg-[#ececec] text-mute',
}

export default function OrderLookupPage() {
  const [phone, setPhone] = useState('')
  const [orders, setOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!phone.trim()) return

    setLoading(true)
    const supabase = createClient()

    const { data } = await supabase
      .from('orders')
      .select(`*, order_items(*)`)
      .eq('customer_phone', phone.trim())
      .order('created_at', { ascending: false })

    setOrders(data || [])
    setSearched(true)
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-snow pb-10">
      <PageHeader title="주문 내역 조회" subtitle="연락처로 내 주문을 찾아요" />

      <main className="panel min-h-[70vh] px-4 pt-6 pb-8">
        <p className="eyebrow">Find my order</p>
        <h2 className="h-title text-[1.5rem] mb-3">내 주문 찾기</h2>
        <form onSubmit={handleSearch} className="mb-8">
          <label className="field-label">연락처로 조회</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="010-0000-0000"
            className="field mb-3"
            required
          />
          <button type="submit" disabled={loading} className="btn-primary">
            <SearchIcon className="w-5 h-5" />
            {loading ? '조회 중...' : '조회하기'}
          </button>
        </form>

        {searched && (
          <div className="space-y-4">
            {orders.length === 0 ? (
              <div className="tile p-8 text-center">
                <p className="font-extrabold text-lg text-ink">주문 내역이 없습니다</p>
                <p className="text-sm text-mute mt-1">연락처를 다시 확인해 주세요</p>
              </div>
            ) : (
              orders.map((order) => (
                <div key={order.id} className="tile p-5">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <p className="font-heading font-bold text-ink">{order.order_number}</p>
                      <p className="text-xs text-faint">
                        {new Date(order.created_at).toLocaleString('ko-KR')}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-[2px] ${
                        STATUS_STYLE[order.status] || 'bg-[#ececec] text-mute'
                      }`}
                    >
                      {order.status === 'pending' ? '대기중' :
                       order.status === 'preparing' ? '준비중' :
                       order.status === 'ready' ? '픽업가능' :
                       order.status === 'completed' ? '완료' : order.status}
                    </span>
                  </div>

                  <div className="bg-snow rounded-[2px] p-3 mb-3 text-sm border border-line">
                    {order.order_items?.map((item: any) => (
                      <div key={item.id} className="flex justify-between py-1">
                        <span className="font-bold text-ink">{item.product_name}</span>
                        <span className="text-mute">{item.quantity}개</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-between items-baseline">
                    <span className="font-bold text-ink">총액</span>
                    <span className="font-heading font-extrabold text-2xl text-leaf-500">
                      {order.total_amount.toLocaleString()}
                      <span className="font-sans text-base ml-0.5">원</span>
                    </span>
                  </div>

                  {order.pickup_time && (
                    <p className="text-sm text-mute mt-2 flex items-center gap-1.5">
                      <PinIcon className="w-4 h-4 text-wine" /> 픽업: {order.pickup_time}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  )
}
