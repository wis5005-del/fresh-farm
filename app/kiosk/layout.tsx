import type { Metadata } from 'next'
import './kiosk.css'

export const metadata: Metadata = {
  title: '키오스크 | 프레시 팜',
  description: '프레시 팜 현장 주문 키오스크',
  robots: { index: false, follow: false },
}

export default function KioskLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
