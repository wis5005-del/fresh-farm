'use client'

import { useEffect, useRef } from 'react'
import { CloseIcon } from '../Icons'

// 하단 시트 (모바일) / 가운데 대화상자 (데스크톱)
export function Sheet({
  title,
  subtitle,
  onClose,
  footer,
  children,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="absolute inset-0 bg-black/40" onClick={onClose} aria-label="닫기" tabIndex={-1} />
      <div className="relative w-full sm:max-w-lg max-h-[92dvh] flex flex-col bg-bg rounded-t-3xl sm:rounded-3xl fade-up">
        <div className="flex items-start gap-2 px-5 pt-5 pb-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-title font-bold text-text">{title}</h2>
            {subtitle && <p className="mt-0.5 text-caption text-text-3 truncate">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="icon-btn -mr-2 -mt-1" aria-label="닫기">
            <CloseIcon className="w-6 h-6" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="px-5 pt-3 safe-bottom border-t border-line-soft bg-surface sm:rounded-b-3xl">{footer}</div>}
      </div>
    </div>
  )
}
