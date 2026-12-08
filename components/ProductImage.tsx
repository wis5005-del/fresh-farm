import { ImageIcon } from "./Icons";

// 상품 이미지 (없으면 중립 회색 타일 + 선 아이콘)
export function ProductImage({
  src,
  alt,
  className = "",
  iconClassName = "w-7 h-7",
  dim = false,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  iconClassName?: string;
  dim?: boolean;
}) {
  if (src) {
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className={`object-cover bg-fill ${dim ? "opacity-50 grayscale-[40%]" : ""} ${className}`}
      />
    );
  }
  return (
    <div className={`bg-fill grid place-items-center text-text-4 ${className}`} role="img" aria-label={alt}>
      <ImageIcon className={iconClassName} strokeWidth={1.5} />
    </div>
  );
}
