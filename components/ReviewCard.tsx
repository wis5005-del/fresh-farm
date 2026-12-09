import type { Review } from '@/types'

/** 카카오톡 말풍선 점 (후기 출처 표시용) */
function KakaoDot() {
  return (
    <span className="w-3 h-3 rounded-full bg-[#fee500] inline-grid place-items-center flex-none" aria-hidden="true">
      <svg viewBox="0 0 24 24" className="w-2 h-2 fill-dark">
        <path d="M12 4C6.8 4 2.7 7.2 2.7 11.2c0 2.6 1.7 4.8 4.3 6.1l-1 3.7c-.1.3.2.5.5.3l4.4-2.9c.4 0 .7.1 1.1.1 5.2 0 9.3-3.2 9.3-7.2S17.2 4 12 4z" />
      </svg>
    </span>
  )
}

export function ReviewCard({ review, square = false, className = '' }: { review: Review; square?: boolean; className?: string }) {
  const kakao = /카카오/.test(review.source)
  return (
    <article className={`bg-surface rounded-[16px] shadow-[0_0_0_1px_var(--line-soft)] overflow-hidden ${className}`}>
      {review.image_url ? (
        <img
          src={review.image_url}
          alt=""
          loading="lazy"
          className={`w-full object-cover bg-fill ${square ? 'aspect-square' : 'aspect-[16/11]'}`}
        />
      ) : null}
      <div className="px-4 pt-3.5 pb-4">
        <p className="text-[14px] leading-[21px] tracking-[-0.02em] text-text line-clamp-3 whitespace-pre-line">{review.body}</p>
        <p className="mt-2.5 flex items-center gap-1.5 text-micro text-text-3 min-w-0">
          {kakao && <KakaoDot />}
          <span className="truncate">
            {review.author_name}님 · {review.source}
          </span>
        </p>
        {review.product_name && (
          <p className="mt-3 rounded-[8px] bg-fill px-2 py-1.5 text-micro font-medium text-text-2 truncate">{review.product_name}</p>
        )}
      </div>
    </article>
  )
}
