'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/PageHeader'
import { PinIcon, WalletIcon } from '@/components/Icons'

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
    <div className="min-h-screen paper-bg pb-10">
      <PageHeader title="주문하기" subtitle="픽업 정보를 알려주세요" backHref="/cart" />

      <main className="max-w-md mx-auto px-4 pt-3">
        <div className="card p-5 mb-4">
          <h2 className="font-display text-xl text-leaf-800 mb-3">주문 상품</h2>
          <div className="space-y-2">
            {cart.map((item) => (
              <div key={item.id} className="flex items-center gap-3 text-sm">
                {item.image_url ? (
                  <img src={item.image_url} alt={item.name} className="w-10 h-10 rounded-xl object-cover border border-line shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-sand grid place-items-center shrink-0">🍎</div>
                )}
                <span className="flex-1 min-w-0 truncate font-semibold">
                  {item.name} <span className="text-bark-soft font-medium">× {item.quantity}</span>
                </span>
                <span className="font-bold shrink-0">{(item.price * item.quantity).toLocaleString()}원</span>
              </div>
            ))}
          </div>
          <hr className="ticket-divider my-4" />
          <div className="flex justify-between items-baseline">
            <span className="font-bold text-bark-soft">총액</span>
            <span className="font-display text-3xl text-leaf-700">{total.toLocaleString()}원</span>
          </div>
          <p className="mt-3 flex items-center gap-2 text-xs text-bark-soft bg-harvest-soft rounded-xl px-3 py-2">
            <WalletIcon className="w-4 h-4 text-terracotta shrink-0" />
            결제는 픽업할 때 현장에서 해요.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card p-5 space-y-4">
          <h2 className="font-display text-xl text-leaf-800 flex items-center gap-2">
            <PinIcon className="w-5 h-5 text-terracotta" /> 픽업 정보
          </h2>
          <div>
            <label className="field-label">이름</label>
            <input name="name" required className="field" placeholder="이름을 입력하세요" />
          </div>
          <div>
            <label className="field-label">연락처</label>
            <input name="phone" required className="field" inputMode="tel" placeholder="010-0000-0000" />
          </div>
          <div>
            <label className="field-label">픽업 시간</label>
            <input name="pickupTime" className="field" placeholder="예: 14:00 ~ 15:00" />
          </div>
          <div>
            <label className="field-label">요청사항</label>
            <textarea name="memo" className="field" rows={3} placeholder="추가 요청사항이 있으면 적어주세요" />
          </div>
          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? '주문 중...' : '주문 완료'}
          </button>
        </form>
      </main>
    </div>
  )
}
