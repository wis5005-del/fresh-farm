'use client'

// v4a '마켓 저널' 공용 조각: 사진, 시트(포커스 가두기), 헤더, 아이콘
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { Sprout } from '@/components/Brand'
import { safeImageSrc } from '@/lib/brand'

type IconProps = { className?: string; size?: number; strokeWidth?: number }
function Svg({ size = 22, strokeWidth = 1.7, className = '', children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={'flex-none ' + className}
    >
      {children}
    </svg>
  )
}
export const ISearch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M20 20l-4.2-4.2" />
  </Svg>
)
export const IOrders = (p: IconProps) => (
  <Svg {...p}>
    <rect x="5" y="4" width="14" height="17" rx="2" />
    <path d="M9 4.5V3h6v1.5M9 10h6M9 14h6M9 18h3" />
  </Svg>
)
export const IBag = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 8h14l-1 12a1 1 0 0 1-1 .9H7a1 1 0 0 1-1-.9L5 8z" />
    <path d="M9 10V7a3 3 0 0 1 6 0v3" />
  </Svg>
)
export const IPlus = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
)
export const IMinus = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M5 12h14" />
  </Svg>
)
export const IClose = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
)
export const IBack = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Svg>
)
export const IArrow = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Svg>
)
export const IClock = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </Svg>
)
export const IStore = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9" />
    <path d="M3 10l1.6-5.2A1 1 0 0 1 5.6 4h12.8a1 1 0 0 1 1 .8L21 10" />
    <path d="M3 10h18M9.5 20v-5h5v5" />
  </Svg>
)
export const ISwap = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 8h14l-3-3M20 16H6l3 3" />
  </Svg>
)
export const ICheck = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
)
export const IAlert = (p: IconProps) => (
  <Svg strokeWidth={2} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.5v.01" />
  </Svg>
)
export const IChevron = ({ open = false, ...p }: IconProps & { open?: boolean }) => (
  <Svg {...p} className={(p.className || '') + (open ? ' rotate-180' : '')}>
    <path d="M6 9l6 6 6-6" />
  </Svg>
)

/** 상품 사진 (1:1 자리를 미리 잡고, 없거나 깨지면 새싹 기본 이미지) */
export function Photo({ src, alt, compact = false, className = 'v-photo' }: { src: string | null | undefined; alt: string; compact?: boolean; className?: string }) {
  const safe = safeImageSrc(src)
  const [broken, setBroken] = useState<string | null>(null)
  if (!safe || broken === safe) {
    return (
      <div className="v-fbx" role="img" aria-label={alt ? alt + ' 사진 준비 중' : '사진 준비 중'}>
        <Sprout size={compact ? 24 : 40} strokeWidth={1.5} />
        {!compact && <span>사진 준비 중</span>}
      </div>
    )
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={safe} alt={alt} className={className} loading="lazy" decoding="async" onError={() => setBroken(safe)} />
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

/**
 * 바텀 시트: 열려 있는 동안 나머지 화면은 inert(포커스·클릭 불가), Tab은 시트 안에서만 돌고,
 * Esc로 닫히고, 닫히면 열기 전 위치로 포커스가 돌아가요.
 */
export function Sheet({
  onClose,
  label,
  labelledBy,
  initialFocus,
  children,
  footer,
  className = '',
}: {
  onClose: () => void
  label?: string
  labelledBy?: string
  initialFocus?: React.RefObject<HTMLElement | null>
  children: React.ReactNode
  footer?: React.ReactNode
  className?: string
}) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const el = document.createElement('div')
    el.setAttribute('data-v4a-sheet', '')
    el.className = 'v4a-sheet-host'
    // .v4a 토큰을 시트에도 적용
    el.classList.add('v4a')
    el.style.minHeight = '0'
    el.style.background = 'transparent'
    document.body.appendChild(el)
    const prevFocus = document.activeElement as HTMLElement | null
    const others = Array.from(document.body.children).filter((c) => c !== el && !c.hasAttribute('inert')) as HTMLElement[]
    others.forEach((c) => c.setAttribute('inert', ''))
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHost(el)
    return () => {
      others.forEach((c) => c.removeAttribute('inert'))
      document.body.style.overflow = prevOverflow
      el.remove()
      if (prevFocus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (!host) return
    const target = initialFocus?.current || panel.current?.querySelector<HTMLElement>(FOCUSABLE) || panel.current
    target?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null || n === document.activeElement)
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === first || !panel.current.contains(document.activeElement))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [host, initialFocus])

  if (!host) return null
  return createPortal(
    <>
      <div className="v-scrim" onClick={() => closeRef.current()} aria-hidden="true" />
      <div className="v-sheet-pos">
        <div
          ref={panel}
          className={'v-sheet ' + className}
          role="dialog"
          aria-modal="true"
          aria-label={labelledBy ? undefined : label}
          aria-labelledby={labelledBy}
          tabIndex={-1}
        >
          <span className="v-handle" aria-hidden="true" />
          <div className="scroll">{children}</div>
          {footer && <div className="foot">{footer}</div>}
        </div>
      </div>
    </>,
    host,
  )
}

/** 로고: 새싹 라인 + 프레시팜 */
export function Logo() {
  return (
    <Link href="/" className="v-logo" aria-label="프레시팜 홈">
      <Sprout size={26} strokeWidth={1.7} />
      <b>프레시팜</b>
    </Link>
  )
}

/** 손님 화면 헤더: 로고 + 검색·주문 조회·장바구니 (태블릿 이상은 가운데 검색칸 + 글자 버튼) */
export function StoreHeader({ cartCount, onSearch }: { cartCount: number; onSearch?: () => void }) {
  return (
    <header className="v-hdr">
      <div className="v-wrap v-hdr-in">
        <Logo />
        {onSearch ? (
          <button type="button" className="v-hsearch" onClick={onSearch}>
            <ISearch size={18} />
            <span>상품을 검색해 보세요</span>
          </button>
        ) : (
          <Link href="/?search=1" className="v-hsearch">
            <ISearch size={18} />
            <span>상품을 검색해 보세요</span>
          </Link>
        )}
        <nav className="flex items-center -mr-2 sm:mr-0" aria-label="바로 가기">
          {onSearch ? (
            <button type="button" className="v-ibtn v-icon-only" aria-label="상품 검색" onClick={onSearch}>
              <ISearch />
            </button>
          ) : (
            <Link href="/?search=1" className="v-ibtn v-icon-only" aria-label="상품 검색">
              <ISearch />
            </Link>
          )}
          <Link href="/order-lookup" className="v-ibtn v-icon-only" aria-label="주문 조회">
            <IOrders />
          </Link>
          <Link href="/cart" className="v-ibtn v-icon-only" aria-label={'장바구니 ' + cartCount + '개'}>
            <IBag />
            {cartCount > 0 && <span className="v-cnt v-num">{cartCount}</span>}
          </Link>
          <Link href="/order-lookup" className="v-htext">
            <IOrders size={18} />
            주문 조회
          </Link>
          <Link href="/cart" className="v-htext" aria-label={'장바구니 ' + cartCount + '개'}>
            <IBag size={18} />
            장바구니
            {cartCount > 0 && <span className="v-pill v-num">{cartCount}</span>}
          </Link>
        </nav>
      </div>
    </header>
  )
}

/** 뒤로 가기 헤더 */
export function BackHeader({ title, href = '/', right }: { title: string; href?: string; right?: React.ReactNode }) {
  return (
    <header className="v-back">
      <div className="v-narrow v-back-in" style={{ paddingInline: '.375rem' }}>
        <Link href={href} className="v-ibtn" aria-label="뒤로 가기">
          <IBack />
        </Link>
        <h1 className="flex-1 min-w-0 truncate">{title}</h1>
        {right}
      </div>
    </header>
  )
}

/** 가격 덩어리: 할인율 + 정가 + 판매가 + 단가 */
export function PriceBlock({ price, pct, original, unit, size = 'card', muted = false }: { price: number; pct: number | null; original?: number | null; unit?: string | null; size?: 'card' | 'sheet'; muted?: boolean }) {
  if (size === 'sheet') {
    return (
      <div>
        <div className="flex items-baseline gap-2 flex-wrap">
          {pct && <span className="v-pct v-num" style={{ fontSize: '1.5rem' }}>{pct}%</span>}
          <span className="v-price v-num" style={{ fontSize: '2rem' }}>
            {price.toLocaleString()}원
          </span>
          {pct && original ? <span className="v-orig v-num" style={{ fontSize: '1rem' }}>{original.toLocaleString()}원</span> : null}
        </div>
        {unit && <p className="v-unit v-num" style={{ fontSize: '.875rem' }}>{unit}</p>}
      </div>
    )
  }
  return (
    <>
      {pct && original ? (
        <p className="v-dc v-num">
          <span className="v-pct">{pct}%</span>
          <span className="v-orig">
            <span className="v-sr">정가 </span>
            {original.toLocaleString()}원
          </span>
        </p>
      ) : null}
      <p className={'v-price v-num' + (pct ? '' : ' mt-1')} style={muted ? { color: 'var(--c-ink-3)' } : undefined}>
        {price.toLocaleString()}원
      </p>
      {unit && <p className="v-unit v-num">{unit}</p>}
    </>
  )
}

export function useUid(prefix: string) {
  return prefix + useId().replace(/:/g, '')
}
