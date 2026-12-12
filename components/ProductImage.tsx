'use client'

import { useState } from 'react'
import { Sprout } from './Brand'
import { CATEGORY_LABEL, inferCategory, safeImageSrc, type ProductCategory } from '@/lib/brand'

const ACCENT = '#1F5C3F'
const MONO2 = '#9EB5A7'
const BG: Record<ProductCategory, string> = { fruit: '#EDF2EE', veg: '#E9F0EB', side: '#F1F3EF', etc: '#EDF2EE' }

/** 카테고리별 모노라인 아이콘 (56 그리드, 1.5px) */
export function CategoryIcon({ category, size = 54 }: { category: ProductCategory; size?: number }) {
  if (category === 'etc') return <Sprout size={Math.round(size * 0.9)} color={ACCENT} strokeWidth={1.5} />
  const s = { fill: 'none', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' as const }
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="block flex-none">
      {category === 'fruit' && (
        <>
          <path d="M28 18c-5-4-14-1-14 9 0 9 6 18 11 18 1.5 0 2-.7 3-.7s1.5.7 3 .7c5 0 11-9 11-18 0-10-9-13-14-9z" stroke={ACCENT} {...s} />
          <path d="M28 18c0-4 1.5-7 4-9" stroke={ACCENT} {...s} />
          <path d="M32 13c3-3 7-3 9-2-1 3-4.5 5-9 2z" stroke={MONO2} {...s} />
        </>
      )}
      {category === 'veg' && (
        <>
          <path d="M20 22h16l-6.5 28.5a1.7 1.7 0 0 1-3 0L20 22z" stroke={ACCENT} {...s} />
          <path d="M20 22c0-2 3.6-3.5 8-3.5s8 1.5 8 3.5" stroke={ACCENT} {...s} />
          <path d="M28 18.5c0-5-1-8-3-11M28 18.5c0-5 1-8 4-11M28 18.5c-3-3-7-4-10-4" stroke={MONO2} {...s} />
          <path d="M23.5 31h4M28.5 39h3" stroke={MONO2} {...s} />
        </>
      )}
      {category === 'side' && (
        <>
          <path d="M8 29h40c0 9.5-8 16-20 16S8 38.5 8 29z" stroke={ACCENT} {...s} />
          <path d="M20 50h16" stroke={ACCENT} {...s} />
          <path d="M19 24c-2-2-2-4 0-6s2-4 0-6M28 22c-2-2-2-4 0-6s2-4 0-6M37 24c-2-2-2-4 0-6s2-4 0-6" stroke={MONO2} {...s} />
        </>
      )}
    </svg>
  )
}

/** 사진이 없거나 못 불러왔을 때: 세이지 도트 배경 + 카테고리 아이콘 (깨진 이미지 아이콘은 절대 보이지 않아요) */
export function PhotoFallback({
  category,
  variant = 'thumb',
  alt,
  className = '',
  iconClassName,
  dim = false,
  corner = true,
}: {
  category: ProductCategory
  variant?: 'card' | 'wide' | 'thumb'
  alt: string
  className?: string
  iconClassName?: string
  dim?: boolean
  /** 카드 왼쪽 위 카테고리 라벨 (다른 배지가 그 자리에 있으면 false) */
  corner?: boolean
}) {
  const label = CATEGORY_LABEL[category]
  return (
    <div
      role="img"
      aria-label={alt ? `${alt} (사진 준비 중)` : '사진 준비 중'}
      className={`ff-dots relative overflow-hidden grid place-items-center ${dim ? 'opacity-60 grayscale-[40%]' : ''} ${className}`}
      style={{ backgroundColor: BG[category] }}
    >
      {variant === 'thumb' ? (
        <span className={`grid place-items-center ${iconClassName || 'w-[58%] h-[58%] max-w-14 max-h-14'}`}>
          <span className="w-full h-full [&>svg]:w-full [&>svg]:h-full">
            <CategoryIcon category={category} />
          </span>
        </span>
      ) : (
        <>
          <svg
            className={`absolute pointer-events-none ${variant === 'wide' ? '-right-8 -top-8 opacity-25' : '-right-[30px] -top-[30px] opacity-50'}`}
            width={variant === 'wide' ? 160 : 110}
            height={variant === 'wide' ? 160 : 110}
            viewBox="0 0 110 110"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="55" cy="55" r="30" stroke={ACCENT} strokeOpacity=".14" />
            <circle cx="55" cy="55" r="46" stroke={ACCENT} strokeOpacity=".1" />
            <circle cx="55" cy="55" r="54" stroke={ACCENT} strokeOpacity=".06" />
          </svg>
          {variant === 'card' && corner && (
            <span className="absolute top-2.5 left-2.5 h-[22px] px-[9px] rounded-full bg-white/90 text-[11px] leading-[22px] font-semibold text-text-2">
              {label.corner}
            </span>
          )}
          <span className={`ff-halo ${variant === 'wide' ? 'ff-halo-wide' : ''}`}>
            <CategoryIcon category={category} size={variant === 'wide' ? 64 : 50} />
          </span>
          <span
            className={`absolute inset-x-0 text-center font-semibold whitespace-nowrap text-[#5b7c69] ${
              variant === 'wide' ? 'bottom-5 text-[11px] leading-[14px] tracking-[0.1em]' : 'bottom-[11px] text-[9.5px] leading-3 tracking-[0.07em]'
            }`}
          >
            {variant === 'wide' ? (
              <>
                FRESH FARM<i className="not-italic opacity-55 mx-0.5">·</i>사진 준비 중
              </>
            ) : (
              '사진 준비 중'
            )}
          </span>
        </>
      )}
    </div>
  )
}

/**
 * 상품 이미지. 주소가 없거나, CSP가 막는 외부 주소이거나, 불러오기에 실패하면 카테고리 폴백을 보여줘요.
 * variant: card(상품 카드) · wide(상세 시트 배너) · thumb(장바구니·주문 썸네일, 기본)
 */
export function ProductImage({
  src,
  alt,
  name,
  category,
  variant = 'thumb',
  className = '',
  iconClassName,
  dim = false,
  corner = true,
}: {
  src: string | null | undefined
  alt: string
  /** 카테고리 추정용 상품명 (없으면 alt) */
  name?: string | null
  category?: ProductCategory
  variant?: 'card' | 'wide' | 'thumb'
  className?: string
  iconClassName?: string
  dim?: boolean
  corner?: boolean
}) {
  const safe = safeImageSrc(src)
  const [failed, setFailed] = useState<string | null>(null)
  const cat = category ?? inferCategory(name ?? alt)

  if (!safe || failed === safe) {
    return <PhotoFallback category={cat} variant={variant} alt={alt} className={className} iconClassName={iconClassName} dim={dim} corner={corner} />
  }
  return (
    <img
      src={safe}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(safe)}
      className={`object-cover ${dim ? 'opacity-50 grayscale-[40%]' : ''} ${className}`}
      style={{ backgroundColor: BG[cat] }}
    />
  )
}
