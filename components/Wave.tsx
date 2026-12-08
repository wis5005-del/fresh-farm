// 초록 영역 아래에 붙는 물결 모양 경계 (크림색으로 이어짐)
export function Wave({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 24"
      preserveAspectRatio="none"
      className={`block w-full h-6 text-cream ${className}`}
      aria-hidden="true"
    >
      <path
        d="M0 24V10C40 0 80 0 120 8s80 14 120 6S320 0 360 4s30 4 40 6v14z"
        fill="currentColor"
      />
    </svg>
  );
}
