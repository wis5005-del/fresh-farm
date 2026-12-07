'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function CheckoutPage() {
  const [cart, setCart] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem('cart') || '[]')
    if (saved.length === 0) {
      router.push('/cart')
      return
    }
    setCart(saved)
  }, [router])

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)

    const form = e.currentTarget
    const formData = new FormData(form)

    const name = formData.get('name') as string
    const phone = formData.get('phone') as string
    const pickupTime = formData.get('pickupTime') as string
    const memo = formData.get('memo') as string

    const supabase = createClient()

    const { data: order, error } = await supabase
      .from('orders')
      .insert({
        customer_name: name,
        customer_phone: phone,
        pickup_time: pickupTime || null,
        memo: memo || null,
        total_amount: total,
        status: 'pending',
        order_number: `ORD-${Date.now().toString().slice(-8)}`,
      })
      .select()
      .single()

    if (error || !order) {
      alert('주문에 실패했습니다.')
      setLoading(false)
      return
    }

    for (const item of cart) {
      await supabase.from('order_items').insert({
        order_id: order.id,
        product_id: item.id,
        product_name: item.name,
        quantity: item.quantity,
        price: item.price,
      })

      await supabase
        .from('products')
        .update({ stock: item.stock - item.quantity })
        .eq('id', item.id)
    }

    localStorage.removeItem('cart')
    setLoading(false)
    router.push(`/order-complete?orderId=${order.id}`)
  }

  return (
    <div className="min-h-screen bg-[#f7f5f2]">
      <header className="bg-[#2d5a3d] text-white">
        <div className="max-w-md mx-auto px-4 py-4 flex items-center gap-3">
          <a href="/cart" className="text-white/80">←</a>
          <h1 className="text-lg font-bold">주문하기</h1>
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 py-6">
        <div className="bg-white rounded-2xl p-5 border border-[#e5e0d8] mb-4">
          <h2 className="font-medium mb-3">주문 상품</h2>
          {cart.map((item) => (
            <div key={item.id} className="flex justify-between text-sm py-1">
              <span>{item.name} × {item.quantity}</span>
              <span>{(item.price * item.quantity).toLocaleString()}원</span>
            </div>
          ))}
          <div className="border-t mt-3 pt-3 flex justify-between font-bold">
            <span>총액</span>
            <span className="text-[#2d5a3d]">{total.toLocaleString()}원</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-5 border border-[#e5e0d8] space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">이름</label>
            <input name="name" required className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">연락처</label>
            <input name="phone" required className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">픽업 시간</label>
            <input name="pickupTime" className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3" placeholder="예: 14:00 ~ 15:00" />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">요청사항</label>
            <textarea name="memo" className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3" rows={3} />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#2d5a3d] text-white py-4 rounded-xl font-medium disabled:bg-gray-400"
          >
            {loading ? '주문 중...' : '주문 완료'}
          </button>
        </form>
      </main>
    </div>
  )
}