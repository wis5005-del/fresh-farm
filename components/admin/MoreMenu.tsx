'use client'

import { useEffect, useRef, useState } from 'react'
import { MoreIcon } from '../Icons'

export type MenuItem = { label: string; onClick?: () => void; href?: string; danger?: boolean; disabled?: boolean }

// 자주 쓰지 않는 기능을 모아 두는 ⋯ 메뉴
export function MoreMenu({ items, label = '더보기' }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const cls = (it: MenuItem) =>
    `w-full text-left px-4 h-12 flex items-center text-body font-medium transition-colors hover:bg-fill disabled:text-text-4 ${
      it.danger ? 'text-danger' : 'text-text'
    }`

  return (
    <div className="relative" ref={ref}>
      <button type="button" className="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreIcon className="w-6 h-6" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-40 w-52 py-1.5 rounded-2xl bg-surface shadow-[var(--shadow-float)] ring-1 ring-line-soft fade-up">
          {items.map((it) =>
            it.href ? (
              <a key={it.label} role="menuitem" href={it.href} className={cls(it)}>
                {it.label}
              </a>
            ) : (
              <button
                key={it.label}
                role="menuitem"
                type="button"
                disabled={it.disabled}
                className={cls(it)}
                onClick={() => {
                  setOpen(false)
                  it.onClick?.()
                }}
              >
                {it.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  )
}
