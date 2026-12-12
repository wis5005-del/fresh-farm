// 프레시팜 브랜드 요소: 새싹 모노라인 심볼, 워드마크

/** 새싹 모노라인 심볼 (48 그리드, 선 굵기는 크기와 상관없이 일정) */
export function Sprout({
  size = 24,
  color = 'currentColor',
  leafColor,
  strokeWidth = 1.6,
  className = '',
}: {
  size?: number
  color?: string
  /** 오른쪽 잎 색 (보조 톤). 없으면 color와 같아요 */
  leafColor?: string
  strokeWidth?: number
  className?: string
}) {
  const common = { fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, vectorEffect: 'non-scaling-stroke' as const, strokeWidth }
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={`block flex-none overflow-visible ${className}`}>
      <path d="M24 43V23" stroke={color} {...common} />
      <path d="M24 30C14 30 9 24 9 15c9 0 15 5 15 15z" stroke={color} {...common} />
      <path d="M24 24C24 14 29 8 39 8c0 10-5 16-15 16z" stroke={leafColor || color} {...common} />
    </svg>
  )
}

/** 초록 사각 배지 안의 흰 새싹 */
export function BrandMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid place-items-center bg-accent flex-none ${className}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.32) }}
    >
      <Sprout size={Math.round(size * 0.64)} color="#fff" strokeWidth={1.7} />
    </span>
  )
}

/** 손님 화면 헤더용: 새싹 마크 + 프레시팜 / FRESH FARM */
export function BrandLockup({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[9px] ${className}`}>
      <BrandMark size={28} />
      <span className="flex flex-col gap-[3px]">
        <span className="text-[17px] leading-[17px] font-bold tracking-[-0.04em] text-text">프레시팜</span>
        <span className="text-[8.5px] leading-[9px] font-semibold tracking-[0.24em] text-text-4">FRESH FARM</span>
      </span>
    </span>
  )
}

// 타이포그래피 중심의 워드마크 + 작은 마크 (주문 완료 화면 등 기존 화면용)
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <BrandMark size={24} />
      <span className="text-[1.125rem] leading-none font-bold tracking-[-0.04em] text-text">프레시팜</span>
    </span>
  )
}
