import Link from 'next/link'

const ACCENT = '#1F5C3F'
const MONO2 = '#9EB5A7'

export type EmptyKind = 'cart' | 'orders' | 'search'

/** 빈 화면 모노라인 일러스트 (64 그리드, 1.5px, 새싹이 어딘가에 숨어 있어요) */
function Illustration({ kind }: { kind: EmptyKind }) {
  const s = { fill: 'none', strokeWidth: 1.5 }
  return (
    <svg width="80" height="80" viewBox="0 0 64 64" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="relative">
      {kind === 'cart' && (
        <>
          <path d="M12 32h40l-4.5 21a3 3 0 0 1-2.9 2.3H19.4a3 3 0 0 1-2.9-2.3L12 32z" stroke={ACCENT} {...s} />
          <path d="M9 32h46" stroke={ACCENT} {...s} />
          <path d="M25 38v12M32 38v12M39 38v12" stroke={MONO2} {...s} />
          <path d="M32 32V19" stroke={ACCENT} {...s} />
          <path d="M32 25c-6 0-9-3.4-9-8.5 5.5 0 9 3 9 8.5z" stroke={ACCENT} {...s} />
          <path d="M32 22c0-6 3-9.5 9-9.5 0 6-3.2 9.5-9 9.5z" stroke={MONO2} {...s} />
        </>
      )}
      {kind === 'orders' && (
        <>
          <path d="M16 8h28v47l-4.67-3.5L34.67 55 30 51.5 25.33 55l-4.66-3.5L16 55V8z" stroke={ACCENT} {...s} />
          <path d="M23 23h14M23 30h14M23 37h8" stroke={MONO2} {...s} />
          <path d="M44 24c0-9 5-14 13-14 0 9-4.5 14-13 14z" stroke={ACCENT} {...s} />
          <path d="M44 24l8-8" stroke={ACCENT} {...s} />
        </>
      )}
      {kind === 'search' && (
        <>
          <path d="M27 11a17 17 0 1 0 0 34 17 17 0 0 0 0-34z" stroke={MONO2} {...s} />
          <path d="M40 40l15 15" stroke={ACCENT} {...s} />
          <path d="M27 36V26" stroke={ACCENT} {...s} />
          <path d="M27 30c-5 0-8-2.8-8-7 4.8 0 8 2.6 8 7z" stroke={ACCENT} {...s} />
          <path d="M27 27c0-5 2.6-7.5 8-7.5 0 5-2.8 7.5-8 7.5z" stroke={ACCENT} {...s} />
        </>
      )}
    </svg>
  )
}

/** 원형 배경 + 점선 링 안의 일러스트 */
export function EmptyIllustration({ kind }: { kind: EmptyKind }) {
  return (
    <div className="relative mx-auto w-28 h-28 rounded-full bg-[#eef4f0] grid place-items-center">
      <span className="absolute -inset-2 rounded-full border-[1.5px] border-dashed border-[#9eb5a7] opacity-60" aria-hidden="true" />
      <Illustration kind={kind} />
    </div>
  )
}

type Action = { label: string; href: string } | { label: string; onClick: () => void }

/** 빈 화면 카드: 장바구니 · 주문 내역 조회 · 카테고리/검색 */
export function EmptyState({
  kind,
  title,
  description,
  action,
  className = '',
}: {
  kind: EmptyKind
  title: string
  description: string
  action?: Action
  className?: string
}) {
  const btn =
    'btn h-12 px-[22px] rounded-[12px] bg-accent text-white text-[15px] hover:bg-accent-hover active:bg-accent-press mt-[22px]'
  return (
    <section className={`bg-surface rounded-[20px] shadow-[0_0_0_1px_var(--line-soft)] px-6 pt-[30px] pb-6 text-center ${className}`}>
      <EmptyIllustration kind={kind} />
      <h2 className="mt-6 text-[19px] leading-[26px] font-bold tracking-[-0.035em]">{title}</h2>
      <p className="mt-1.5 text-[14px] leading-[21px] text-text-3">{description}</p>
      {action &&
        ('href' in action ? (
          <Link href={action.href} className={btn}>
            {action.label}
          </Link>
        ) : (
          <button type="button" onClick={action.onClick} className={btn}>
            {action.label}
          </button>
        ))}
    </section>
  )
}
