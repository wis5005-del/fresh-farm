import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "프레시팜 · 오늘의 상품",
  description: "매일 새로 들어오는 신선한 농산물. 프레시팜에서 주문하고 매장에서 픽업하세요.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// 시작화면 표시 여부를 첫 화면을 그리기 전에 정해요 (홈 "/" + 이번 세션에 처음일 때만).
// 키 이름은 components/IntroSplash.tsx의 INTRO_SEEN_KEY와 같아야 해요. ?nointro 를 붙이면 건너뛰어요.
const INTRO_SCRIPT = `try{if(location.pathname==="/"&&!/[?&]nointro\\b/.test(location.search)&&!sessionStorage.getItem("ff_intro_seen")){document.documentElement.setAttribute("data-intro","1")}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
