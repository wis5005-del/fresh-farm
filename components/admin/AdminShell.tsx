'use client'

import { createContext, useContext, useState, useSyncExternalStore } from 'react'
import { BackIcon } from '../Icons'
import { Toast, useToast } from '../Toast'

const ADMIN_PASSWORD = '1234'

type ToastFn = (message: string, tone?: 'success' | 'error') => void
const ToastCtx = createContext<ToastFn>(() => {})
export const useAdminToast = () => useContext(ToastCtx)

const AUTH_EVENT = 'admin-auth-change'
const subscribeAuth = (cb: () => void) => {
  window.addEventListener(AUTH_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(AUTH_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}
const noopSubscribe = () => () => {}

export function adminLogout() {
  localStorage.removeItem('admin_auth')
  window.location.assign('/admin')
}

/**
 * 관리자 공통 틀: 로그인 확인 + 상단 바 + 토스트
 * - 비밀번호·저장 방식은 기존과 같습니다 (localStorage admin_auth)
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
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false)
  const authed = useSyncExternalStore(subscribeAuth, () => localStorage.getItem('admin_auth') === 'true', () => false)
  const [password, setPassword] = useState('')
  const [wrong, setWrong] = useState(false)
  const { toast, visible, showToast } = useToast()

  if (!ready) return <main className="min-h-dvh bg-bg" />

  if (!authed) {
    return (
      <main className="min-h-dvh bg-bg grid place-items-center px-5">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (password === ADMIN_PASSWORD) {
              localStorage.setItem('admin_auth', 'true')
              window.dispatchEvent(new Event(AUTH_EVENT))
            } else {
              setWrong(true)
            }
          }}
          className="card w-full max-w-sm p-6 fade-up"
        >
          <h1 className="text-title font-bold text-text">관리자</h1>
          <label className="field-label mt-6" htmlFor="admin-pw">
            비밀번호
          </label>
          <input
            id="admin-pw"
            type="password"
            className="field"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              setWrong(false)
            }}
            autoFocus
            required
            aria-invalid={wrong}
          />
          {wrong && <p className="mt-2 text-caption text-danger">비밀번호가 맞지 않아요</p>}
          <button type="submit" className="btn btn-primary mt-4">
            들어가기
          </button>
        </form>
      </main>
    )
  }

  return (
    <ToastCtx.Provider value={showToast}>
      <div className="min-h-dvh bg-bg">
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
