'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase'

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
    <div className="min-h-screen bg-[#f7f5f2]">
      <header className="bg-[#2d5a3d] text-white">
        <div className="max-w-md mx-auto px-4 py-4 flex items-center gap-3">
          <a href="/" className="text-white/80">←</a>
          <h1 className="text-lg font-bold">주문 내역 조회</h1>
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 py-6">
        <form onSubmit={handleSearch} className="bg-white rounded-2xl p-5 border border-[#e5e0d8] mb-6">
          <label className="block text-sm font-medium text-[#3d3229] mb-2">
            연락처로 조회
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="010-0000-0000"
            className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3 mb-3"
            required
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#2d5a3d] text-white py-3.5 rounded-xl font-medium disabled:bg-gray-400"
          >
            {loading ? '조회 중...' : '조회하기'}
          </button>
        </form>

        {searched && (
          <div className="space-y-4">
            {orders.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center border border-[#e5e0d8]">
                <p className="text-gray-500">주문 내역이 없습니다</p>
              </div>
            ) : (
              orders.map((order) => (
                <div key={order.id} className="bg-white rounded-2xl p-5 border border-[#e5e0d8]">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <p className="font-medium">{order.order_number}</p>
                      <p className="text-xs text-gray-400">
                        {new Date(order.created_at).toLocaleString('ko-KR')}
                      </p>
                    </div>
                    <span className="text-xs px-2 py-1 rounded-full bg-[#eef4f0] text-[#2d5a3d]">
                      {order.status === 'pending' ? '대기중' :
                       order.status === 'preparing' ? '준비중' :
                       order.status === 'ready' ? '픽업가능' :
                       order.status === 'completed' ? '완료' : order.status}
                    </span>
                  </div>

                  <div className="bg-[#f7f5f2] rounded-xl p-3 mb-3 text-sm">
                    {order.order_items?.map((item: any) => (
                      <div key={item.id} className="flex justify-between py-1">
                        <span>{item.product_name}</span>
                        <span>{item.quantity}개</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-between font-medium">
                    <span>총액</span>
                    <span className="text-[#2d5a3d]">{order.total_amount.toLocaleString()}원</span>
                  </div>

                  {order.pickup_time && (
                    <p className="text-sm text-gray-500 mt-2">픽업: {order.pickup_time}</p>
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