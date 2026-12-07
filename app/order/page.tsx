'use client'

import { useState, useEffect, Suspense } from 'react'
import { createClient } from '@/lib/supabase'
import { useRouter, useSearchParams } from 'next/navigation'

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
      <div className="min-h-screen bg-[#f7f5f2] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl p-6 max-w-md w-full text-center border border-[#e5e0d8]">
          <p className="text-red-600">{error}</p>
          <a href="/" className="text-[#2d5a3d] underline mt-4 inline-block">
            상품 목록으로
          </a>
        </div>
      </div>
    )
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-[#f7f5f2] flex items-center justify-center">
        <p className="text-[#5c4a3a]">상품 정보를 불러오는 중...</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f7f5f2]">
      {/* 헤더 */}
      <header className="bg-[#2d5a3d] text-white">
        <div className="max-w-md mx-auto px-4 py-4 flex items-center gap-3">
          <a href="/" className="text-white/80 hover:text-white">
            ←
          </a>
          <div>
            <h1 className="text-lg font-bold">주문하기</h1>
            <p className="text-xs text-[#c5d9cc]">프레시 팜</p>
          </div>
        </div>
      </header>

      <main className="max-w-md mx-auto px-4 py-6">
        {/* 상품 카드 */}
        <div className="bg-white rounded-2xl overflow-hidden border border-[#e5e0d8] mb-6">
          {product.image_url ? (
            <img
              src={product.image_url}
              alt={product.name}
              className="w-full h-52 object-cover"
            />
          ) : (
            <div className="w-full h-52 bg-[#f0ebe3] flex items-center justify-center">
              <span className="text-5xl">🍎</span>
            </div>
          )}
          <div className="p-4">
            <h2 className="font-semibold text-lg text-[#3d3229]">{product.name}</h2>
            {product.description && (
              <p className="text-sm text-gray-500 mt-1">{product.description}</p>
            )}
            <div className="flex justify-between items-center mt-3">
              <p className="font-bold text-xl text-[#2d5a3d]">
                {product.price.toLocaleString()}원
              </p>
              <p className="text-sm text-gray-400">재고 {product.stock}개</p>
            </div>
          </div>
        </div>

        {/* 주문 폼 */}
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-5 border border-[#e5e0d8] space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#3d3229] mb-1.5">이름</label>
            <input
              type="text"
              name="name"
              required
              className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3 focus:outline-none focus:border-[#2d5a3d]"
              placeholder="이름을 입력하세요"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#3d3229] mb-1.5">연락처</label>
            <input
              type="tel"
              name="phone"
              required
              className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3 focus:outline-none focus:border-[#2d5a3d]"
              placeholder="010-0000-0000"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#3d3229] mb-1.5">수량</label>
            <input
              type="number"
              name="quantity"
              min="1"
              max={product.stock}
              defaultValue="1"
              required
              className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3 focus:outline-none focus:border-[#2d5a3d]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#3d3229] mb-1.5">픽업 시간</label>
            <input
              type="text"
              name="pickupTime"
              className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3 focus:outline-none focus:border-[#2d5a3d]"
              placeholder="예: 14:00 ~ 15:00"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#3d3229] mb-1.5">요청사항</label>
            <textarea
              name="memo"
              className="w-full border border-[#e5e0d8] rounded-xl px-4 py-3 focus:outline-none focus:border-[#2d5a3d]"
              rows={3}
              placeholder="추가 요청사항이 있으면 적어주세요"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#2d5a3d] text-white py-4 rounded-xl font-medium hover:bg-[#234a32] disabled:bg-gray-400 transition-colors"
          >
            {loading ? '주문 중...' : '주문하기'}
          </button>
        </form>

        <a href="/" className="block text-center text-sm text-gray-500 mt-6 underline">
          상품 목록으로 돌아가기
        </a>
      </main>
    </div>
  )
}

export default function OrderPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center text-[#5c4a3a]">로딩 중...</div>}>
      <OrderForm />
    </Suspense>
  )
}