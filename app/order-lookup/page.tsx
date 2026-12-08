'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase'
import { PageHeader } from '@/components/PageHeader'
import { SearchIcon, PinIcon } from '@/components/Icons'

const STATUS_STYLE: Record<string, string> = {
  pending: 'bg-harvest-soft text-[#8a6410]',
  preparing: 'bg-leaf-100 text-leaf-800',
  ready: 'bg-leaf-700 text-cream',
  completed: 'bg-sand text-bark-soft',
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
    <div className="min-h-screen paper-bg pb-10">
      <PageHeader title="주문 내역 조회" subtitle="연락처로 내 주문을 찾아요" />

      <main className="max-w-md mx-auto px-4 pt-3">
        <form onSubmit={handleSearch} className="card p-5 mb-6">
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
              <div className="card p-8 text-center">
                <p className="font-display text-xl text-leaf-700">주문 내역이 없습니다</p>
                <p className="text-sm text-bark-soft mt-1">연락처를 다시 확인해 주세요</p>
              </div>
            ) : (
              orders.map((order) => (
                <div key={order.id} className="card p-5">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <p className="font-display text-lg text-leaf-800">{order.order_number}</p>
                      <p className="text-xs text-bark-mute">
                        {new Date(order.created_at).toLocaleString('ko-KR')}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-extrabold px-3 py-1 rounded-full ${
                        STATUS_STYLE[order.status] || 'bg-sand text-bark-soft'
                      }`}
                    >
                      {order.status === 'pending' ? '대기중' :
                       order.status === 'preparing' ? '준비중' :
                       order.status === 'ready' ? '픽업가능' :
                       order.status === 'completed' ? '완료' : order.status}
                    </span>
                  </div>

                  <div className="bg-cream rounded-2xl p-3 mb-3 text-sm border border-line">
                    {order.order_items?.map((item: any) => (
                      <div key={item.id} className="flex justify-between py-1">
                        <span className="font-semibold">{item.product_name}</span>
                        <span className="text-bark-soft">{item.quantity}개</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-between items-baseline">
                    <span className="font-bold text-bark-soft">총액</span>
                    <span className="font-display text-2xl text-leaf-700">{order.total_amount.toLocaleString()}원</span>
                  </div>

                  {order.pickup_time && (
                    <p className="text-sm text-bark-soft mt-2 flex items-center gap-1.5">
                      <PinIcon className="w-4 h-4 text-terracotta" /> 픽업: {order.pickup_time}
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
