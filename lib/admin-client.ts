'use client'

// 관리자 화면 → 서버 API 호출 도우미. 세션 쿠키(httpOnly)로 인증하고, Supabase 키는 브라우저에 없습니다.
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string; data?: unknown }

export async function adminApi<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  let res: Response
  try {
    res = await fetch(path, {
      method: init.method || 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    return { ok: false, status: 0, error: 'network_error' }
  }
  if (res.status === 401) {
    // 세션 만료 → 로그인 화면으로
    const next = window.location.pathname + window.location.search
    window.location.assign(`/admin/login?next=${encodeURIComponent(next)}`)
    return { ok: false, status: 401, error: 'unauthorized' }
  }
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) {
    const err = (data as { error?: string } | null)?.error || `HTTP ${res.status}`
    return { ok: false, status: res.status, error: err, data }
  }
  return { ok: true, status: res.status, data: data as T }
}

/** 큰 사진은 브라우저에서 줄여서(최대 1600px JPEG) 서버로 올립니다. 서버 한도는 3MB. */
async function shrink(file: File): Promise<Blob> {
  const small = file.size <= 1.5 * 1024 * 1024 && /^image\/(jpeg|png|webp)$/.test(file.type)
  if (small) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    return blob || file
  } catch {
    return file
  }
}

export async function uploadAdminImage(file: File, folder: 'products' | 'templates' | 'reviews'): Promise<string | null> {
  const blob = await shrink(file)
  const form = new FormData()
  form.append('file', blob instanceof File ? blob : new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' }))
  form.append('folder', folder)
  const res = await fetch('/api/admin/upload', { method: 'POST', body: form, credentials: 'same-origin' })
  if (res.status === 401) {
    window.location.assign('/admin/login')
    return null
  }
  if (!res.ok) return null
  const j = (await res.json().catch(() => null)) as { url?: string } | null
  return j?.url ?? null
}

export async function adminLogout() {
  await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {})
  window.location.assign('/admin/login')
}
