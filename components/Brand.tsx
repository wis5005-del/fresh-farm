// 타이포그래피 중심의 워드마크 + 작은 마크
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span aria-hidden="true" className="grid place-items-center w-6 h-6 rounded-[7px] bg-accent">
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 19v-7M12 12.5c0-3.4-2.4-5.3-6-5 0 3.4 2.4 5.3 6 5zM12 12.5c0-3.4 2.4-5.3 6-5 0 3.4-2.4 5.3-6 5z" />
        </svg>
      </span>
      <span className="text-[1.125rem] leading-none font-bold tracking-[-0.04em] text-text">프레시팜</span>
    </span>
  );
}
