import { BackIcon } from "./Icons";
import { Sprout } from "./Logo";

// 하위 페이지 공통 헤더 (뒤로가기 + 제목)
export function PageHeader({
  title,
  subtitle,
  backHref = "/",
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
}) {
  return (
    <header className="bg-leaf-700 leaf-pattern text-cream sticky top-0 z-30 shadow-[0_6px_16px_-10px_rgba(23,51,31,0.7)]">
      <div className="max-w-md mx-auto px-3 py-3 flex items-center gap-1">
        <a
          href={backHref}
          aria-label="뒤로가기"
          className="w-11 h-11 -ml-1 grid place-items-center rounded-full active:bg-white/15"
        >
          <BackIcon />
        </a>
        <div className="flex-1 min-w-0">
          <h1 className="font-display text-[1.35rem] leading-tight truncate">{title}</h1>
          {subtitle && <p className="text-xs text-leaf-100/90 -mt-0.5">{subtitle}</p>}
        </div>
        <Sprout className="w-8 h-8 text-cream/90 shrink-0 mr-1" />
      </div>
      <div className="h-3 bg-cream rounded-t-[1.5rem]" />
    </header>
  );
}
