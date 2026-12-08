// 화면 하단 고정 영역 (iOS 안전 영역 포함)
export function BottomBar({ children, narrow = true }: { children: React.ReactNode; narrow?: boolean }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 pointer-events-none">
      <div className="h-6 bg-gradient-to-t from-bg to-transparent" />
      <div className="bg-bg safe-bottom">
        <div className={`${narrow ? "container-narrow" : "container-page"} pointer-events-auto`}>{children}</div>
      </div>
    </div>
  );
}
