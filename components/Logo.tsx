// 프레시팜 로고: 해 + 새싹 마크, 굵은 워드마크와 영문 보조 라벨
type LogoProps = {
  size?: "sm" | "md" | "lg";
  tone?: "light" | "dark";
};

export function Sprout({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <circle cx="24" cy="18" r="11" fill="#ffd21f" />
      <path d="M24 44V26" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      <path d="M24 31C24 23.5 18.5 19.5 10.5 20.5c0 7.2 5.5 11.2 13.5 10.5z" fill="#638b19" />
      <path d="M24 27.5c0-6 4.2-9.4 11.6-8.6 0 6-4.2 9.6-11.6 8.6z" fill="#8bb53a" />
    </svg>
  );
}

export function Logo({ size = "md", tone = "light" }: LogoProps) {
  const text = size === "lg" ? "text-4xl" : size === "md" ? "text-[1.6rem]" : "text-xl";
  const mark = size === "lg" ? "w-12 h-12" : size === "md" ? "w-10 h-10" : "w-8 h-8";
  const color = tone === "light" ? "text-white" : "text-ink";

  return (
    <span className={`inline-flex items-center gap-2.5 ${color}`}>
      <Sprout className={`${mark} shrink-0`} />
      <span className="flex flex-col leading-none">
        <span className={`${text} font-extrabold tracking-[-0.05em]`}>프레시팜</span>
        <span className="font-heading italic font-medium text-[0.62rem] tracking-[0.22em] uppercase mt-1 text-sun">
          fresh farm
        </span>
      </span>
    </span>
  );
}
