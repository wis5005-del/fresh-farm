'use client'

import { useEffect, useRef, useState } from 'react'
import type { Product } from '@/types'
import { ProductImage } from './ProductImage'
import { ChevronRightIcon, CloseIcon, MinusIcon, PlusIcon, SnowIcon, ThermoIcon } from './Icons'
import { SHOW_STOCK, STORAGE_LABEL, expiryLabel } from '@/lib/product-info'
import { CATEGORY_LABEL, displayName, inferCategory } from '@/lib/brand'

/** 보관 배지 (냉장·냉동·실온) */
export function StorageBadge({ type }: { type: Product['storage_type'] }) {
  if (!type) return null
  const tone =
    type === 'frozen' ? 'bg-dark text-white' : type === 'cold' ? 'bg-accent-soft text-accent' : 'bg-fill-strong text-text-2'
  return (
    <span className={`inline-flex items-center gap-1 h-6 px-[9px] rounded-[6px] text-micro leading-6 font-semibold ${tone}`}>
      {type === 'room' ? <ThermoIcon className="w-3 h-3" strokeWidth={2} /> : <SnowIcon className="w-3 h-3" strokeWidth={2} />}
      {STORAGE_LABEL[type].badge}
    </span>
  )
}

function InfoCell({ label, value, sub, className = '' }: { label: string; value?: string | null; sub?: string | null; className?: string }) {
  return (
    <div className={`px-4 py-3.5 min-w-0 ${className}`}>
      <p className="text-micro text-text-3">{label}</p>
      <p className="mt-0.5 text-body font-semibold tracking-[-0.02em] num break-keep">{value || '-'}</p>
      {sub && <p className="text-micro text-text-3 break-keep">{sub}</p>}
    </div>
  )
}

/**
 * 상품 상세 바텀시트: 큰 사진, 보관 배지, 원산지·중량·소비기한, 설명, 수량 + 담기
 * (주문 마감 줄은 매장 정보가 정해지면 추가 — 이번 범위에서 제외)
 */
export function ProductSheet({
  product,
  inCart,
  onClose,
  onAdd,
}: {
  product: Product
  inCart: number
  onClose: () => void
  onAdd: (qty: number) => void
}) {
  const [qty, setQty] = useState(1)
  const closeRef = useRef<HTMLButtonElement>(null)
  const soldOut = product.stock <= 0
  const max = Math.max(0, product.stock - inCart)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  const storage = product.storage_type ? STORAGE_LABEL[product.storage_type] : null
  const expiry = expiryLabel(product.sale_date, product.shelf_life_days)
  const hasInfo = !!(storage || product.origin || product.weight || product.composition || expiry || product.expiry_note)
  const reviews = product.review_count ?? 0
  const name = displayName(product.name)
  const category = inferCategory(product.name, product.description)

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={name}>
      <button type="button" className="absolute inset-0 bg-dark/50 dim-in" onClick={onClose} aria-label="닫기" tabIndex={-1} />
      <div className="relative w-full max-w-[36rem] max-h-[calc(100dvh-44px)] bg-surface rounded-t-[20px] overflow-hidden flex flex-col sheet-up">
        <div className="overflow-y-auto overscroll-contain">
          <div className="relative">
            <ProductImage
              src={product.image_url}
              alt={name}
              name={product.name}
              category={category}
              variant="wide"
              dim={soldOut}
              className="w-full aspect-[16/10] max-h-[340px]"
            />
            <span className="absolute top-2 left-1/2 -ml-[18px] w-9 h-1 rounded-full bg-dark/30" aria-hidden="true" />
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-surface/90 grid place-items-center text-text"
            >
              <CloseIcon className="w-5 h-5" />
            </button>
          </div>

          <div className="px-5 pt-5 pb-6">
            {(product.storage_type || product.today_only) && (
              <div className="flex gap-1.5">
                <StorageBadge type={product.storage_type} />
                {product.today_only && (
                  <span className="inline-flex items-center h-6 px-[9px] rounded-[6px] text-micro leading-6 font-semibold bg-surface text-accent shadow-[inset_0_0_0_1px_var(--accent)]">
                    오늘만
                  </span>
                )}
              </div>
            )}
            {category !== 'etc' && (
              <p className={(product.storage_type || product.today_only ? 'mt-3 ' : '') + 'text-micro font-semibold tracking-[0.06em] text-accent'}>
                {CATEGORY_LABEL[category].short}
              </p>
            )}
            <h2
              className={(category !== 'etc' ? 'mt-1 ' : product.storage_type || product.today_only ? 'mt-3 ' : '') + 'text-title font-bold tracking-[-0.02em]'}
            >
              {name}
            </h2>
            <div className="mt-1 flex items-center justify-between gap-3">
              {reviews > 0 ? (
                <a href={`/reviews?product=${encodeURIComponent(product.name)}`} className="inline-flex items-center gap-0.5 text-caption text-text-3">
                  후기 <span className="num">{reviews.toLocaleString()}</span>개 <ChevronRightIcon className="w-3.5 h-3.5" />
                </a>
              ) : (
                <span />
              )}
              {soldOut ? (
                <span className="text-caption font-medium text-text-3">품절</span>
              ) : (
                product.stock <= SHOW_STOCK && (
                  <span className="text-caption font-medium text-danger num">{product.stock}개 남았어요</span>
                )
              )}
            </div>
            <p className="mt-2 text-[24px] leading-8 font-bold tracking-[-0.03em] num">
              {product.price.toLocaleString()}
              <small className="ml-px text-[17px] font-semibold">원</small>
            </p>

            {hasInfo && (
              <div className="mt-5 rounded-[14px] bg-bg overflow-hidden">
                <div className="grid grid-cols-2 border-b border-line">
                  <InfoCell label="보관 방법" value={storage?.title} sub={product.storage_note || storage?.hint} />
                  <InfoCell label="원산지" value={product.origin} sub={product.origin_note} />
                </div>
                <div className="grid grid-cols-2">
                  <InfoCell label="중량 · 구성" value={product.weight || product.composition} sub={product.weight ? product.composition : null} />
                  <InfoCell label="소비기한" value={expiry || product.expiry_note} sub={expiry ? product.expiry_note : null} />
                </div>
              </div>
            )}

            {product.description && (
              <p className="mt-5 text-body leading-6 text-text-2 whitespace-pre-line">{product.description}</p>
            )}
          </div>
        </div>

        <div className="border-t border-line-soft px-5 pt-3 safe-bottom flex gap-3 items-center bg-surface">
          {soldOut ? (
            <button type="button" className="btn btn-primary flex-1" disabled>
              품절됐어요
            </button>
          ) : (
            <>
              <div className="h-14 w-32 flex-none rounded-[14px] shadow-[inset_0_0_0_1px_var(--line)] flex items-center justify-between px-1.5">
                <button
                  type="button"
                  className="w-9 h-9 grid place-items-center text-text disabled:text-text-4"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  disabled={qty <= 1}
                  aria-label="수량 빼기"
                >
                  <MinusIcon className="w-5 h-5" />
                </button>
                <span className="text-[16px] font-semibold num" aria-live="polite">
                  {qty}
                </span>
                <button
                  type="button"
                  className="w-9 h-9 grid place-items-center text-text disabled:text-text-4"
                  onClick={() => setQty((q) => Math.min(Math.max(1, max), q + 1))}
                  disabled={qty >= max}
                  aria-label="수량 더하기"
                >
                  <PlusIcon className="w-5 h-5" />
                </button>
              </div>
              <button type="button" className="btn btn-primary flex-1 num" disabled={max <= 0} onClick={() => onAdd(qty)}>
                {max <= 0 ? '재고만큼 담았어요' : `${(product.price * qty).toLocaleString()}원 담기`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
