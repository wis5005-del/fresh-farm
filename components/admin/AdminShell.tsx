'use client'

import { createContext, useContext } from 'react'
import { BackIcon } from '../Icons'
import { Toast, useToast } from '../Toast'

type ToastFn = (message: string, tone?: 'success' | 'error') => void
const ToastCtx = createContext<ToastFn>(() => {})
export const useAdminToast = () => useContext(ToastCtx)

export { adminLogout } from '@/lib/admin-client'

/**
 * 관리자 공통 틀: 상단 바 + 토스트
 * - 로그인 확인은 서버(proxy.ts, API)가 서명된 세션 쿠키로 합니다
 */
export function AdminShell({
  title,
  backHref,
  right,
  toastBelow = false,
  children,
}: {
  title: string
  backHref?: string
  right?: React.ReactNode
  toastBelow?: boolean
  children: React.ReactNode
}) {
  const { toast, visible, showToast } = useToast()

  return (
    <ToastCtx.Provider value={showToast}>
      <div className="v4a min-h-dvh bg-bg">
        <header className="sticky top-0 z-30 bg-bg/90 backdrop-blur border-b border-line-soft">
          <div className="container-narrow flex items-center h-14 gap-1 !px-3">
            {backHref && (
              <a href={backHref} className="icon-btn -ml-1" aria-label="뒤로">
                <BackIcon className="w-6 h-6" />
              </a>
            )}
            <h1 className={`text-headline font-bold text-text flex-1 truncate ${backHref ? '' : 'pl-2'}`}>{title}</h1>
            {right}
          </div>
        </header>
        {children}
        <Toast toast={toast} visible={visible} below={toastBelow} />
      </div>
    </ToastCtx.Provider>
  )
}
