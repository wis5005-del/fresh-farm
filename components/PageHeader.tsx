import { BackIcon } from "./Icons";
import { Sprout } from "./Logo";

// 하위 페이지 공통 헤더 (차콜 바 + 뒤로가기 + 제목)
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
    <header className="bg-ink text-white sticky top-0 z-30 border-b-[3px] border-leaf-500">
      <div className="max-w-3xl mx-auto px-3 py-3 flex items-center gap-1">
        <a
          href={backHref}
          aria-label="뒤로가기"
          className="w-11 h-11 -ml-1 grid place-items-center active:bg-white/15"
        >
          <BackIcon />
        </a>
        <div className="flex-1 min-w-0">
          <h1 className="text-[1.15rem] font-extrabold tracking-[-0.03em] leading-tight truncate">{title}</h1>
          {subtitle && <p className="text-xs text-faint">{subtitle}</p>}
        </div>
        <Sprout className="w-8 h-8 text-white shrink-0 mr-1" />
      </div>
    </header>
  );
}
