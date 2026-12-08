'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { dateKST, todayKST } from '@/lib/kst'
import { OrderItem } from '@/types'

const ADMIN_PASSWORD = '1234'

const statusOptions = [
  { value: 'pending', label: '대기중' },
  { value: 'preparing', label: '준비중' },
  { value: 'ready', label: '픽업가능' },
  { value: 'completed', label: '완료' },
  { value: 'cancelled', label: '취소' },
]

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [password, setPassword] = useState('')
  const [orders, setOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [todayStats, setTodayStats] = useState({ count: 0, total: 0 })

  useEffect(() => {
    const saved = localStorage.getItem('admin_auth')
    if (saved === 'true') {
      setIsAuthenticated(true)
    }
    loadOrders()
  }, [])

  async function loadOrders() {
    const supabase = createClient()
    const { data } = await supabase
      .from('orders')
      .select(`*, order_items(*)`)
      .order('created_at', { ascending: false })

    if (data) {
      setOrders(data)

      // 오늘 매출 계산
      const today = todayKST()
      const todayOrders = data.filter(
        (order) => dateKST(new Date(order.created_at)) === today
      )
      const total = todayOrders.reduce((sum, o) => sum + o.total_amount, 0)
      setTodayStats({ count: todayOrders.length, total })
    }
    setLoading(false)
  }

  function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    if (password === ADMIN_PASSWORD) {
      localStorage.setItem('admin_auth', 'true')
      setIsAuthenticated(true)
    } else {
      alert('비밀번호가 틀렸습니다.')
    }
  }

  function handleLogout() {
    localStorage.removeItem('admin_auth')
    setIsAuthenticated(false)
  }

  async function updateStatus(orderId: string, newStatus: string) {
    const supabase = createClient()
    await supabase
      .from('orders')
      .update({ status: newStatus })
      .eq('id', orderId)
    loadOrders()
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 p-6">
        <p>로딩 중...</p>
      </main>
    )
  }

  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="bg-white p-8 rounded-xl border w-full max-w-sm">
          <h1 className="text-xl font-bold mb-4">관리자 로그인</h1>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="비밀번호"
            className="w-full border rounded-lg px-3 py-2 mb-4"
            required
          />
          <button
            type="submit"
            className="w-full bg-black text-white py-2 rounded-lg"
          >
            로그인
          </button>
        </form>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold">주문 관리</h1>
          <div className="flex gap-4">
            <a href="/admin/products" className="text-sm text-blue-600 underline">
              상품 관리
            </a>
            <a href="/admin/library" className="text-sm text-blue-600 underline">
              상품 라이브러리
            </a>
            <button onClick={handleLogout} className="text-sm text-red-600 underline">
              로그아웃
            </button>
          </div>
        </div>

        {/* 오늘 매출 */}
        <div className="bg-white rounded-xl p-5 border mb-6">
          <h2 className="font-medium mb-2">오늘 매출</h2>
          <div className="flex gap-8">
            <div>
              <p className="text-2xl font-bold">{todayStats.count}건</p>
              <p className="text-sm text-gray-500">주문 수</p>
            </div>
            <div>
              <p className="text-2xl font-bold">{todayStats.total.toLocaleString()}원</p>
              <p className="text-sm text-gray-500">총 매출</p>
            </div>
          </div>
        </div>

        {orders.length === 0 ? (
          <p className="text-gray-500">아직 들어온 주문이 없습니다.</p>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <div
                key={order.id}
                className="bg-white rounded-xl p-5 shadow-sm border"
              >
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <p className="font-semibold text-lg">{order.customer_name}</p>
                    <p className="text-sm text-gray-500">{order.customer_phone}</p>
                    {order.order_number && (
                      <p className="text-xs text-gray-400 mt-1">주문번호: {order.order_number}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-lg">{order.total_amount.toLocaleString()}원</p>
                    <p className="text-xs text-gray-400">
                      {new Date(order.created_at).toLocaleString('ko-KR')}
                    </p>
                  </div>
                </div>

                <div className="bg-gray-50 rounded-lg p-3 mb-3">
                  {order.order_items?.map((item: OrderItem) => (
                    <div key={item.id} className="flex justify-between text-sm py-1">
                      <span>{item.product_name}</span>
                      <span>{item.quantity}개 × {item.price.toLocaleString()}원</span>
                    </div>
                  ))}
                </div>

                {order.pickup_time && (
                  <p className="text-sm text-gray-600">픽업: {order.pickup_time}</p>
                )}

                {order.memo && (
                  <p className="text-sm text-gray-500 mt-1">메모: {order.memo}</p>
                )}

                <div className="mt-4 flex items-center gap-3">
                  <span className="text-sm text-gray-500">상태:</span>
                  <select
                    value={order.status}
                    onChange={(e) => updateStatus(order.id, e.target.value)}
                    className="border rounded-lg px-3 py-1.5 text-sm"
                  >
                    {statusOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}