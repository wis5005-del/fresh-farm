'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckIcon } from './Icons'

type ToastTone = 'success' | 'error'

/**
 * 가벼운 토스트 (의존성 없음)
 * - 약 2초 후 자동으로 사라져요
 * - below: 하단 고정 바(장바구니 바/CTA)가 있을 때 true → 그 위에 떠요
 */
export function useToast(duration = 2000) {
  const [toast, setToast] = useState<{ message: string; tone: ToastTone; key: number } | null>(null)
  const [visible, setVisible] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      if (timer.current) clearTimeout(timer.current)
      setToast({ message, tone, key: Date.now() })
      setVisible(true)
      timer.current = setTimeout(() => {
        setVisible(false)
        timer.current = setTimeout(() => setToast(null), 200)
      }, duration)
    },
    [duration]
  )

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  return { toast, visible, showToast }
}

export function Toast({
  toast,
  visible,
  below = false,
}: {
  toast: { message: string; tone: ToastTone; key: number } | null
  visible: boolean
  below?: boolean
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={`fixed inset-x-0 z-50 pointer-events-none flex justify-center px-5 transition-[opacity,transform] duration-200 ease-out ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1.5'
      }`}
      style={{
        bottom: below
          ? 'calc(max(16px, env(safe-area-inset-bottom)) + 72px)'
          : 'calc(max(16px, env(safe-area-inset-bottom)) + 8px)',
      }}
    >
      {toast && (
        <div
          key={toast.key}
          className="max-w-full inline-flex items-center gap-2.5 h-12 pl-3.5 pr-5 rounded-full bg-dark text-white text-body font-medium shadow-[var(--shadow-float)]"
        >
          <span
            className={`w-6 h-6 rounded-full grid place-items-center shrink-0 ${
              toast.tone === 'error' ? 'bg-white/10 text-white' : 'bg-white text-accent'
            }`}
          >
            {toast.tone === 'error' ? (
              <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M12 7v6M12 16.5v.5" />
              </svg>
            ) : (
              <CheckIcon className="w-4 h-4" strokeWidth={2.5} />
            )}
          </span>
          <span className="truncate">{toast.message}</span>
        </div>
      )}
    </div>
  )
}
