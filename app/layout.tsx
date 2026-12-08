import type { Metadata, Viewport } from "next";
import { Jua } from "next/font/google";
import "./globals.css";

// 손글씨 느낌의 둥근 제목용 글꼴 (로고, 섹션 제목, 가격 강조)
const jua = Jua({
  variable: "--font-jua",
  weight: "400",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "프레시팜 · 오늘 수확한 신선함",
  description: "오늘 아침 거둔 농산물을 직접 픽업하는 프레시팜 공동구매. 현장 결제, 픽업 전용.",
};

export const viewport: Viewport = {
  themeColor: "#2f5d3a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${jua.variable} h-full antialiased`}>
      <head>
        {/* 본문용 Pretendard (동적 서브셋: 필요한 글자만 내려받아요) */}
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
