// 프레시팜 로고: 새싹 마크 + 손으로 쓴 듯한 워드마크
type LogoProps = {
  size?: "sm" | "md" | "lg";
  tone?: "light" | "dark";
};

export function Sprout({ className = "w-8 h-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d="M24 42V24" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <path d="M24 27C24 17.5 17.5 12.5 8.5 13.5c0 9.2 6.5 14.2 15.5 13.5z" fill="#9bc06f" />
      <path d="M24 23.5c0-8 5.8-12 14-11.2 0 7.6-5.8 12.6-14 11.2z" fill="#e9b949" />
      <path d="M14 14.5c3 2.2 6 5.8 8.5 11" stroke="#437a37" strokeWidth="1.4" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function Logo({ size = "md", tone = "light" }: LogoProps) {
  const text = size === "lg" ? "text-4xl" : size === "md" ? "text-[1.7rem]" : "text-xl";
  const mark = size === "lg" ? "w-11 h-11" : size === "md" ? "w-9 h-9" : "w-7 h-7";
  const color = tone === "light" ? "text-cream" : "text-leaf-700";

  return (
    <span className={`inline-flex items-center gap-2 ${color}`}>
      <span
        className={`${mark} grid place-items-center rounded-full ${
          tone === "light" ? "bg-white/15" : "bg-leaf-100"
        }`}
      >
        <Sprout className="w-[78%] h-[78%]" />
      </span>
      <span className={`font-display ${text} leading-none -rotate-2 inline-block`}>프레시팜</span>
    </span>
  );
}
