'use client'

import { useState } from 'react'

export default function AdminLoginPage() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy || !password) return
    setBusy(true)
    setError('')
    let res: Response | null = null
    try {
      res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
    } catch {
      res = null
    }
    if (res?.ok) {
      const next = new URLSearchParams(window.location.search).get('next') || '/admin'
      // 같은 사이트의 관리자 경로로만 이동 (외부 주소로 튕기는 것 방지)
      window.location.assign(/^\/admin(\/|$|\?)/.test(next) && !next.startsWith('//') ? next : '/admin')
      return
    }
    setBusy(false)
    setPassword('')
    if (res?.status === 429) {
      const j = await res.json().catch(() => null)
      const min = Math.max(1, Math.ceil((Number(j?.retry_after) || 900) / 60))
      setError(`여러 번 틀려서 잠시 잠겼어요. 약 ${min}분 뒤에 다시 시도해 주세요`)
    } else if (res?.status === 401) setError('비밀번호가 맞지 않아요')
    else setError('로그인하지 못했어요. 잠시 후 다시 시도해 주세요')
  }

  return (
    <main className="v4a min-h-dvh bg-bg grid place-items-center px-5">
      <form onSubmit={submit} className="card w-full max-w-sm p-6 fade-up">
        <h1 className="text-title font-bold text-text">프레시팜 관리자</h1>
        <label className="field-label mt-6" htmlFor="admin-pw">
          비밀번호
        </label>
        <input
          id="admin-pw"
          type="password"
          autoComplete="current-password"
          className="field"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value)
            setError('')
          }}
          autoFocus
          required
          aria-invalid={!!error}
        />
        {error && (
          <p className="mt-2 text-caption text-danger" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary mt-4" disabled={busy}>
          {busy ? '확인 중…' : '들어가기'}
        </button>
      </form>
    </main>
  )
}
