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
      <div className="min-h-screen bg-snow flex items-center justify-center p-6">
        <div className="tile p-6 max-w-md w-full text-center">
          <p className="font-extrabold text-lg text-wine">{error}</p>
          <a href="/" className="btn-outline mt-4">
            상품 목록으로
          </a>
        </div>
      </div>
    )
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-ink flex items-center justify-center">
        <div className="text-center text-white">
          <Sprout className="w-14 h-14 mx-auto sway" />
          <p className="font-extrabold text-lg mt-2">상품 정보를 불러오는 중...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-snow pb-10">
      {/* 헤더 */}
      <PageHeader title="주문하기" subtitle="프레시팜" />

      <main className="panel px-4 pt-6 pb-8">
        {/* 상품 카드 */}
        <div className="tile overflow-hidden mb-6">
          {product.image_url ? (
            <img
              src={product.image_url}
              alt={product.name}
              className="w-full h-56 object-cover bg-[#efefef]"
            />
          ) : (
            <div className="w-full h-56 bg-[#efefef] grid place-items-center">
              <span className="text-5xl">🍎</span>
            </div>
          )}
          <div className="p-4">
            <h2 className="font-extrabold text-xl text-ink tracking-[-0.03em]">{product.name}</h2>
            {product.description && (
              <p className="text-sm text-mute mt-1">{product.description}</p>
            )}
            <div className="flex justify-between items-baseline mt-3">
              <p className="font-heading font-extrabold text-3xl text-leaf-500">
                {product.price.toLocaleString()}
                <span className="font-sans text-lg ml-0.5">원</span>
              </p>
              <p className="text-sm text-mute font-semibold">재고 {product.stock}개</p>
            </div>
          </div>
        </div>

        {/* 주문 폼 */}
        <form onSubmit={handleSubmit} className="space-y-4">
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

        <a href="/" className="block text-center text-sm text-mute mt-6 underline">
          상품 목록으로 돌아가기
        </a>
      </main>
    </div>
  )
}

export default function OrderPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center font-extrabold text-lg text-ink">로딩 중...</div>}>
      <OrderForm />
    </Suspense>
  )
}
