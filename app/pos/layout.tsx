import type { Metadata } from 'next'
import './pos.css'

export const metadata: Metadata = {
  title: 'POS | 프레시 팜',
  description: '프레시 팜 매장 직원 계산',
  robots: { index: false, follow: false },
}

export default function PosLayout({ children }: { children: React.ReactNode }) {
  return children
}
