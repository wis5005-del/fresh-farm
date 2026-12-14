'use client'

import { useEffect, useRef } from 'react'
import { ProductImage } from './ProductImage'
import { displayName } from '@/lib/brand'
import { mdSlashW, type CartItem } from '@/lib/pickup'

/**
 * 다른 픽업 날짜 상품을 담을 때 확인 시트 — 한 주문은 픽업 날짜 하나만.
 * "비우고 담기"를 누르면 기존 장바구니를 비우고 새 상품을 담아요.
 */
export function PickupSwitchSheet({
  cart,
  cartDate,
  next,
  nextDate,
  onKeep,
  onSwitch,
}: {
  cart: CartItem[]
  cartDate: string
  next: { name: string; image_url: string | null; spec?: string | null }
  nextDate: string
  onKeep: () => void
  onSwitch: () => void
}) {
  const keepRef = useRef<HTMLButtonElement>(null)
  const total = cart.reduce((s, i) => s + i.price * i.quantity, 0)
  const name = displayName(next.name)

  useEffect(() => {
    keepRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onKeep()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onKeep])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby="pickup-switch-title">
      <button type="button" className="absolute inset-0 bg-dark/50 dim-in" onClick={onKeep} aria-label="닫기" tabIndex={-1} />
      <div className="relative w-full max-w-[36rem] bg-surface rounded-t-[20px] sheet-up px-5 pt-3 safe-bottom">
        <span className="block mx-auto w-9 h-1 rounded-full bg-fill-strong" aria-hidden="true" />
        <h2 id="pickup-switch-title" className="mt-5 text-title font-bold tracking-[-0.03em]">
          픽업 날짜를 바꿀까요?
        </h2>
        <p className="mt-1.5 text-body text-text-3 break-keep">
          장바구니의 <b className="font-semibold text-text-2 num">{mdSlashW(cartDate)}</b> 상품 <span className="num">{cart.length}</span>개를 비우고,{' '}
          <b className="font-semibold text-text-2 num">{mdSlashW(nextDate)}</b> 상품을 담아요.
        </p>

        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-3 rounded-[14px] bg-bg px-3.5 py-3">
            <span className="flex flex-none">
              {cart.slice(0, 2).map((it, i) => (
                <ProductImage
                  key={it.id}
                  src={it.image_url}
                  alt=""
                  name={it.name}
                  className={'w-10 h-10 rounded-[10px] shadow-[0_0_0_2px_var(--bg)] ' + (i > 0 ? '-ml-3' : '')}
                  iconClassName="w-5 h-5"
                />
              ))}
            </span>
            <span className="min-w-0">
              <span className="block text-[14px] leading-5 font-semibold text-text num">
                {mdSlashW(cartDate)} 픽업 · {cart.length}개
              </span>
              <span className="block text-micro text-text-3 num">{total.toLocaleString()}원 · 비워져요</span>
            </span>
          </div>
          <div className="flex items-center gap-3 rounded-[14px] bg-[var(--mint)] px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--sage-2)]">
            <ProductImage src={next.image_url} alt="" name={next.name} className="w-10 h-10 rounded-[10px] flex-none" iconClassName="w-5 h-5" />
            <span className="min-w-0">
              <span className="block text-[14px] leading-5 font-semibold text-text num">{mdSlashW(nextDate)} 픽업 · 새로 담기</span>
              <span className="block text-micro text-text-3 truncate">
                {name}
                {next.spec ? ` ${next.spec}` : ''}
              </span>
            </span>
          </div>
        </div>

        <div className="mt-5 pb-3 grid grid-cols-[1fr_1.4fr] gap-2.5">
          <button ref={keepRef} type="button" onClick={onKeep} className="btn h-14 rounded-[14px] bg-surface text-text text-body font-semibold shadow-[inset_0_0_0_1px_var(--line)] hover:bg-fill">
            그대로 두기
          </button>
          <button type="button" onClick={onSwitch} className="btn h-14 rounded-[14px] bg-accent text-white text-body font-semibold hover:bg-accent-hover active:bg-accent-press">
            비우고 담기
          </button>
        </div>
      </div>
    </div>
  )
}
