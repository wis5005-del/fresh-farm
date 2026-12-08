'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { PageHeader } from '@/components/PageHeader'
import { ProductImage } from '@/components/ProductImage'
import { BottomBar } from '@/components/BottomBar'
import { StoreIcon, CardIcon } from '@/components/Icons'
import { Toast, useToast } from '@/components/Toast'

export default function CheckoutPage() {
  const [cart, setCart] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const { toast, visible, showToast } = useToast()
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

    // 아직 공개 전인 상품이 장바구니에 있으면 주문하지 않아요 (DB 시계로 판단)
    const { data: blocked } = await supabase.rpc('unpublished_product_ids', {
      p_ids: cart.map((item) => item.id),
    })
    if (blocked && blocked.length > 0) {
      const names = cart.filter((item) => blocked.includes(item.id)).map((item) => item.name)
      showToast(`아직 공개 전인 상품이 있어요: ${names.join(', ')}`, 'error')
      setLoading(false)
      return
    }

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
      showToast('주문에 실패했습니다.', 'error')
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
    <div className="min-h-screen bg-bg">
      <PageHeader title="주문하기" backHref="/cart" />

      <form onSubmit={handleSubmit} className="container-narrow pt-6 pb-36 space-y-3">
        <section className="card p-5">
          <h2 className="text-headline font-semibold">픽업 정보</h2>
          <p className="mt-1 text-caption text-text-3">주문 확인과 픽업 안내에 사용됩니다.</p>
          <div className="mt-5 space-y-5">
            <div>
              <label htmlFor="name" className="field-label">이름</label>
              <input id="name" name="name" required autoComplete="name" className="field" placeholder="이름을 입력하세요" />
            </div>
            <div>
              <label htmlFor="phone" className="field-label">연락처</label>
              <input id="phone" name="phone" required autoComplete="tel" inputMode="tel" className="field num" placeholder="010-0000-0000" />
            </div>
            <div>
              <label htmlFor="pickupTime" className="field-label">
                픽업 시간 <span className="font-normal text-text-4">선택</span>
              </label>
              <input id="pickupTime" name="pickupTime" className="field" placeholder="예: 14:00 ~ 15:00" />
            </div>
            <div>
              <label htmlFor="memo" className="field-label">
                요청사항 <span className="font-normal text-text-4">선택</span>
              </label>
              <textarea id="memo" name="memo" className="field" rows={3} placeholder="추가 요청사항이 있으면 적어주세요" />
            </div>
          </div>
        </section>

        <section className="card">
          <div className="px-5 pt-5 pb-1 flex items-baseline justify-between">
            <h2 className="text-headline font-semibold">주문 상품</h2>
            <span className="text-caption text-text-3 num">{cart.length}개</span>
          </div>
          <ul className="px-5 py-2 space-y-3">
            {cart.map((item) => (
              <li key={item.id} className="flex items-center gap-3">
                <ProductImage
                  src={item.image_url}
                  alt={item.name}
                  className="w-12 h-12 rounded-[10px] shrink-0"
                  iconClassName="w-5 h-5"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-body font-medium truncate">{item.name}</p>
                  <p className="text-caption text-text-3 num">{item.quantity}개</p>
                </div>
                <span className="text-body font-semibold num shrink-0">
                  {(item.price * item.quantity).toLocaleString()}원
                </span>
              </li>
            ))}
          </ul>
          <div className="mx-5 h-px bg-line-soft" />
          <div className="px-5 py-5 flex justify-between items-center">
            <span className="text-body font-semibold">결제 예정 금액</span>
            <span className="text-title font-bold num">{total.toLocaleString()}원</span>
          </div>
        </section>

        <section className="rounded-[16px] bg-fill px-5 py-4 space-y-2 text-caption text-text-2">
          <p className="flex items-center gap-2">
            <StoreIcon className="w-4 h-4 text-accent" /> 매장 픽업 전용 상품입니다.
          </p>
          <p className="flex items-center gap-2">
            <CardIcon className="w-4 h-4 text-accent" /> 결제는 픽업할 때 매장에서 진행됩니다.
          </p>
        </section>

        <BottomBar>
          <button type="submit" disabled={loading} className="btn btn-primary">
            {loading ? '주문 중...' : <><span className="num">{total.toLocaleString()}원</span> 주문 완료</>}
          </button>
        </BottomBar>
      </form>
      <Toast toast={toast} visible={visible} below />
    </div>
  )
}
