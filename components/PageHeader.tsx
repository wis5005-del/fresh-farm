import { BackIcon } from "./Icons";

// 하위 페이지 공통 헤더: 흰 배경, 가운데 제목, 얇은 하단선
export function PageHeader({ title, backHref = "/" }: { title: string; subtitle?: string; backHref?: string }) {
  return (
    <header className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-line-soft">
      <div className="container-narrow !px-2 h-14 grid grid-cols-[44px_1fr_44px] items-center">
        <a href={backHref} aria-label="뒤로가기" className="icon-btn">
          <BackIcon className="w-6 h-6" />
        </a>
        <h1 className="text-center text-headline font-semibold tracking-[-0.02em] truncate">{title}</h1>
        <span />
      </div>
    </header>
  );
}
