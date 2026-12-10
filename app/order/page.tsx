'use client'

import Link from 'next/link'
import { useState, useEffect, Suspense } from 'react'
import { createClient } from '@/lib/supabase'
import type { Product } from '@/types'
import { checkoutKey, placeOrder } from '@/lib/orders'
import { useRouter, useSearchParams } from 'next/navigation'
import { PageHeader } from '@/components/PageHeader'
import { ProductImage } from '@/components/ProductImage'
import { BottomBar } from '@/components/BottomBar'
import { Toast, useToast } from '@/components/Toast'

function OrderForm() {
  const searchParams = useSearchParams()
  const productId = searchParams.get('product')
  const router = useRouter()

  const [loading, setLoading] = useState(false)
  const { toast, visible, showToast } = useToast()
  const [product, setProduct] = useState<Product | null>(null)
  const [loadError, setError] = useState('')
  const error = productId ? loadError : '상품 정보가 없습니다.'

  useEffect(() => {
    if (!productId) return

    const supabase = createClient()
    // 공개된 상품만 돌려주는 DB 함수 (매입가 같은 내부 정보는 빠져 있어요)
    supabase.rpc('public_products_by_ids', { p_ids: [productId] }).then(({ data, error }) => {
      const row = Array.isArray(data) ? data[0] : null
      if (error || !row) {
        setError('상품을 찾을 수 없거나 아직 공개되지 않았습니다.')
        return
      }
      setProduct(row)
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
      showToast('재고보다 많이 주문할 수 없습니다.', 'error')
      setLoading(false)
      return
    }

    const items = [{ product_id: product.id, quantity }]
    const res = await placeOrder(createClient(), {
      name,
      phone,
      items,
      pickupTime,
      memo,
      idempotencyKey: checkoutKey(items, phone),
    })
    if (!res.ok) {
      showToast(res.message, 'error')
      setLoading(false)
      return
    }
    const order = { id: res.order.order_id }

    setLoading(false)
    router.push(`/order-complete?orderId=${order.id}`)
  }

  if (error) {
    return (
      <div className="min-h-screen bg-bg">
        <PageHeader title="주문하기" />
        <div className="container-narrow pt-6">
          <div className="card py-12 px-6 text-center">
            <p className="text-headline font-semibold">{error}</p>
            <Link href="/" className="btn btn-secondary mt-5">
              상품 목록으로
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-bg">
        <PageHeader title="주문하기" />
        <div className="container-narrow pt-6 space-y-3">
          <div className="aspect-[4/3] rounded-[16px] skeleton" />
          <div className="h-5 w-2/3 rounded skeleton" />
          <div className="h-6 w-1/3 rounded skeleton" />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-bg">
      <PageHeader title="주문하기" />

      <form onSubmit={handleSubmit} className="container-narrow pt-6 pb-36 space-y-3">
        <section className="card overflow-hidden">
          <ProductImage
            src={product.image_url}
            alt={product.name}
            className="w-full aspect-[4/3]"
            iconClassName="w-10 h-10"
          />
          <div className="p-5">
            <h2 className="text-title font-bold tracking-[-0.02em]">{product.name}</h2>
            {product.description && (
              <p className="mt-1.5 text-body text-text-3">{product.description}</p>
            )}
            <div className="mt-4 flex justify-between items-baseline">
              <p className="text-display font-bold num">{product.price.toLocaleString()}원</p>
              <p className="text-caption text-text-3 num">재고 {product.stock}개</p>
            </div>
          </div>
        </section>

        <section className="card p-5 space-y-5">
          <h2 className="text-headline font-semibold">주문 정보</h2>
          <div>
            <label htmlFor="o-name" className="field-label">이름</label>
            <input id="o-name" type="text" name="name" required autoComplete="name" className="field" placeholder="이름을 입력하세요" />
          </div>

          <div>
            <label htmlFor="o-phone" className="field-label">연락처</label>
            <input id="o-phone" type="tel" name="phone" required autoComplete="tel" className="field num" placeholder="010-0000-0000" />
          </div>

          <div>
            <label htmlFor="o-qty" className="field-label">수량</label>
            <input
              id="o-qty"
              type="number"
              name="quantity"
              min="1"
              max={product.stock}
              defaultValue="1"
              required
              className="field num"
            />
          </div>

          <div>
            <label htmlFor="o-time" className="field-label">
              픽업 시간 <span className="font-normal text-text-4">선택</span>
            </label>
            <input id="o-time" type="text" name="pickupTime" className="field" placeholder="예: 14:00 ~ 15:00" />
          </div>

          <div>
            <label htmlFor="o-memo" className="field-label">
              요청사항 <span className="font-normal text-text-4">선택</span>
            </label>
            <textarea
              id="o-memo"
              name="memo"
              className="field"
              rows={3}
              placeholder="추가 요청사항이 있으면 적어주세요"
            />
          </div>
        </section>

        <Link href="/" className="block py-2 text-center text-caption text-text-3 hover:text-text-2 transition-colors">
          상품 목록으로 돌아가기
        </Link>

        <BottomBar>
          <button type="submit" disabled={loading} className="btn btn-primary">
            {loading ? '주문 중...' : '주문하기'}
          </button>
        </BottomBar>
      </form>
      <Toast toast={toast} visible={visible} below />
    </div>
  )
}

export default function OrderPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <OrderForm />
    </Suspense>
  )
}
