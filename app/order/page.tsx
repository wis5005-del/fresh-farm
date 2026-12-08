'use client'

import { useState, useEffect, Suspense } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter, useSearchParams } from 'next/navigation'
import { PageHeader } from '@/components/PageHeader'
import { Sprout } from '@/components/Logo'

function OrderForm() {
  const searchParams = useSearchParams()
  const productId = searchParams.get('product')
  const router = useRouter()

  const [loading, setLoading] = useState(false)
  const [product, setProduct] = useState<any>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!productId) {
      setError('상품 정보가 없습니다.')
      return
    }

    const supabase = createClient()
    supabase
      .from('products')
      .select('*')
      .eq('id', productId)
      .single()
      .then(({ data, error }) => {
        if (error || !data) {
          setError('상품을 찾을 수 없습니다.')
        } else {
          setProduct(data)
        }
      })
  }, [productId])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!product) return

    setLoading(true)
    const form = e.currentTarget
    const formData = new FormData(form)

    const name = formData.get('name') as string
    const phone = formData.get('phone') as string
    const quantity = Number(formData.get('quantity'))
    const pickupTime = formData.get('pickupTime') as string
    const memo = formData.get('memo') as string

    if (quantity > product.stock) {
      alert('재고보다 많이 주문할 수 없습니다.')
      setLoading(false)
      return
    }

    const supabase = createClient()

    const { data: order, error: orderError } = await supabase
      .from('orders')
      .insert({
        customer_name: name,
        customer_phone: phone,
        pickup_time: pickupTime || null,
        memo: memo || null,
        total_amount: product.price * quantity,
        status: 'pending',
        order_number: `ORD-${Date.now().toString().slice(-8)}`,
      })
      .select()
      .single()

    if (orderError || !order) {
      console.error(orderError)
      alert('주문 저장에 실패했습니다.')
      setLoading(false)
      return
    }

    await supabase.from('order_items').insert({
      order_id: order.id,
      product_id: product.id,
      product_name: product.name,
      quantity: quantity,
      price: product.price,
    })

    await supabase
      .from('products')
      .update({ stock: product.stock - quantity })
      .eq('id', product.id)

    setLoading(false)
    router.push(`/order-complete?orderId=${order.id}`)
  }

  if (error) {
    return (
      <div className="min-h-screen paper-bg flex items-center justify-center p-6">
        <div className="card p-6 max-w-md w-full text-center">
          <p className="font-display text-xl text-terracotta">{error}</p>
          <a href="/" className="btn-ghost mt-4">
            상품 목록으로
          </a>
        </div>
      </div>
    )
  }

  if (!product) {
    return (
      <div className="min-h-screen paper-bg flex items-center justify-center">
        <div className="text-center">
          <Sprout className="w-12 h-12 mx-auto text-leaf-700 sway" />
          <p className="font-display text-xl text-leaf-700 mt-2">상품 정보를 불러오는 중...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen paper-bg pb-10">
      {/* 헤더 */}
      <PageHeader title="주문하기" subtitle="프레시팜" />

      <main className="max-w-md mx-auto px-4 pt-3">
        {/* 상품 카드 */}
        <div className="card overflow-hidden mb-5">
          <div className="p-2 pb-0">
            {product.image_url ? (
              <img
                src={product.image_url}
                alt={product.name}
                className="w-full h-52 object-cover rounded-[1.2rem]"
              />
            ) : (
              <div className="w-full h-52 bg-sand rounded-[1.2rem] grid place-items-center">
                <span className="text-5xl">🍎</span>
              </div>
            )}
          </div>
          <div className="p-4">
            <h2 className="font-bold text-lg text-bark">{product.name}</h2>
            {product.description && (
              <p className="text-sm text-bark-soft mt-1">{product.description}</p>
            )}
            <div className="flex justify-between items-baseline mt-3">
              <p className="font-display text-3xl text-leaf-700">
                {product.price.toLocaleString()}원
              </p>
              <p className="text-sm text-bark-mute font-semibold">재고 {product.stock}개</p>
            </div>
          </div>
        </div>

        {/* 주문 폼 */}
        <form onSubmit={handleSubmit} className="card p-5 space-y-4">
          <div>
            <label className="field-label">이름</label>
            <input type="text" name="name" required className="field" placeholder="이름을 입력하세요" />
          </div>

          <div>
            <label className="field-label">연락처</label>
            <input type="tel" name="phone" required className="field" placeholder="010-0000-0000" />
          </div>

          <div>
            <label className="field-label">수량</label>
            <input
              type="number"
              name="quantity"
              min="1"
              max={product.stock}
              defaultValue="1"
              required
              className="field"
            />
          </div>

          <div>
            <label className="field-label">픽업 시간</label>
            <input type="text" name="pickupTime" className="field" placeholder="예: 14:00 ~ 15:00" />
          </div>

          <div>
            <label className="field-label">요청사항</label>
            <textarea
              name="memo"
              className="field"
              rows={3}
              placeholder="추가 요청사항이 있으면 적어주세요"
            />
          </div>

          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? '주문 중...' : '주문하기'}
          </button>
        </form>

        <a href="/" className="block text-center text-sm text-bark-soft mt-6 underline">
          상품 목록으로 돌아가기
        </a>
      </main>
    </div>
  )
}

export default function OrderPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center font-display text-xl text-leaf-700">로딩 중...</div>}>
      <OrderForm />
    </Suspense>
  )
}
