'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ProductTemplate, Review } from '@/types'
import { AdminShell, useAdminToast } from '@/components/admin/AdminShell'
import { Sheet } from '@/components/admin/Sheet'
import { PlusIcon, ImageIcon } from '@/components/Icons'
import { adminApi, uploadAdminImage } from '@/lib/admin-client'
import { shortDate } from '@/lib/admin-ui'

export default function AdminReviewsPage() {
  return (
    <AdminShell title="고객 후기" backHref="/admin">
      <ReviewsAdmin />
    </AdminShell>
  )
}

type Draft = {
  id?: string
  body: string
  author_name: string
  product_name: string
  image_url: string
  is_visible: boolean
}

const EMPTY: Draft = { body: '', author_name: '', product_name: '', image_url: '', is_visible: true }

function ReviewsAdmin() {
  const showToast = useAdminToast()
  const [reviews, setReviews] = useState<Review[] | null>(null)
  const [names, setNames] = useState<string[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)

  const load = useCallback(async () => {
    const [r, t] = await Promise.all([
      adminApi<{ reviews: Review[] }>('/api/admin/reviews'),
      adminApi<{ templates: ProductTemplate[] }>('/api/admin/templates'),
    ])
    if (!r.ok) showToast('후기를 불러오지 못했어요', 'error')
    setReviews(r.ok ? r.data.reviews : [])
    if (t.ok) setNames(t.data.templates.map((x) => x.name))
  }, [showToast])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  async function uploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !draft) return
    if (file.size > 10 * 1024 * 1024) {
      showToast('10MB 이하 사진만 올릴 수 있어요', 'error')
      return
    }
    setUploading(true)
    const url = await uploadAdminImage(file, 'reviews')
    setUploading(false)
    if (!url) {
      showToast('사진을 올리지 못했어요', 'error')
      return
    }
    setDraft((d) => (d ? { ...d, image_url: url } : d))
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!draft || busy || !draft.body.trim()) return
    setBusy(true)
    const body = {
      body: draft.body.trim(),
      author_name: draft.author_name.trim() || '고객',
      product_name: draft.product_name.trim() || null,
      image_url: draft.image_url || null,
      is_visible: draft.is_visible,
    }
    const res = draft.id
      ? await adminApi(`/api/admin/reviews/${draft.id}`, { method: 'PATCH', body })
      : await adminApi('/api/admin/reviews', { method: 'POST', body })
    setBusy(false)
    if (!res.ok) {
      showToast('저장하지 못했어요', 'error')
      return
    }
    setDraft(null)
    await load()
    showToast(draft.id ? '수정했어요' : '후기를 올렸어요')
  }

  async function toggle(r: Review) {
    const next = !r.is_visible
    setReviews((list) => list?.map((x) => (x.id === r.id ? { ...x, is_visible: next } : x)) ?? null)
    const res = await adminApi(`/api/admin/reviews/${r.id}`, { method: 'PATCH', body: { is_visible: next } })
    if (!res.ok) {
      setReviews((list) => list?.map((x) => (x.id === r.id ? { ...x, is_visible: !next } : x)) ?? null)
      showToast('바꾸지 못했어요', 'error')
      return
    }
    showToast(next ? '손님 화면에 보여요' : '숨겼어요')
  }

  async function remove() {
    if (!draft?.id || busy) return
    if (!confirm('이 후기를 삭제할까요?')) return
    setBusy(true)
    const res = await adminApi(`/api/admin/reviews/${draft.id}`, { method: 'DELETE' })
    setBusy(false)
    if (!res.ok) {
      showToast('삭제하지 못했어요', 'error')
      return
    }
    setDraft(null)
    await load()
    showToast('삭제했어요')
  }

  const visible = reviews?.filter((r) => r.is_visible).length ?? 0

  return (
    <>
      <p className="text-caption text-text-3">
        카카오톡 오픈채팅 후기 중 골라서 올려요. 손님 홈과 &lsquo;후기 전체&rsquo; 화면에 보여요.
      </p>
      <button type="button" className="btn btn-primary mt-4" onClick={() => setDraft({ ...EMPTY })}>
        <PlusIcon className="w-5 h-5" strokeWidth={2.25} /> 후기 올리기
      </button>

      <h2 className="mt-8 text-headline font-bold">
        후기 <span className="num text-text-3 font-semibold">{reviews ? `${visible} / ${reviews.length}` : ''}</span>
      </h2>
      {!reviews ? (
        <div className="mt-3 space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl skeleton" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="card mt-3 py-10 text-center text-body text-text-3">아직 올린 후기가 없어요</div>
      ) : (
        <ul className="mt-3 space-y-2">
          {reviews.map((r) => (
            <li key={r.id} className="card p-3 flex gap-3 items-center">
              <button
                type="button"
                className="flex-1 min-w-0 flex gap-3 items-center text-left"
                onClick={() =>
                  setDraft({
                    id: r.id,
                    body: r.body,
                    author_name: r.author_name,
                    product_name: r.product_name || '',
                    image_url: r.image_url || '',
                    is_visible: r.is_visible !== false,
                  })
                }
              >
                {r.image_url ? (
                  <img src={r.image_url} alt="" className={`w-14 h-14 rounded-[10px] object-cover flex-none ${r.is_visible ? '' : 'opacity-40'}`} />
                ) : (
                  <span className="w-14 h-14 rounded-[10px] bg-fill grid place-items-center text-text-4 flex-none">
                    <ImageIcon className="w-5 h-5" />
                  </span>
                )}
                <span className="min-w-0">
                  <span className={`block text-body line-clamp-2 ${r.is_visible ? 'text-text' : 'text-text-4'}`}>{r.body}</span>
                  <span className="block mt-0.5 text-micro text-text-3 truncate">
                    {r.author_name}님{r.product_name ? ` · ${r.product_name}` : ''} · {shortDate(new Date(r.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }))}
                  </span>
                </span>
              </button>
              <label className="flex flex-col items-center gap-1 text-micro text-text-3 flex-none w-12">
                <input
                  type="checkbox"
                  className="w-6 h-6 accent-[#1F5C3F]"
                  checked={r.is_visible !== false}
                  onChange={() => toggle(r)}
                  aria-label={`${r.author_name}님 후기 손님 화면에 보이기`}
                />
                {r.is_visible ? '보임' : '숨김'}
              </label>
            </li>
          ))}
        </ul>
      )}

      {draft && (
        <Sheet
          title={draft.id ? '후기 수정' : '후기 올리기'}
          onClose={() => setDraft(null)}
          footer={
            <button type="submit" form="review-form" className="btn btn-primary" disabled={busy || uploading || !draft.body.trim()}>
              {busy ? '저장 중…' : draft.id ? '저장' : '올리기'}
            </button>
          }
        >
          <form id="review-form" onSubmit={save} className="space-y-4">
            <div>
              <p className="field-label">사진</p>
              <div className="flex items-center gap-3">
                {draft.image_url ? (
                  <img src={draft.image_url} alt="" className="w-20 h-20 rounded-xl object-cover" />
                ) : (
                  <span className="w-20 h-20 rounded-xl bg-fill grid place-items-center text-text-4">
                    <ImageIcon className="w-6 h-6" />
                  </span>
                )}
                <label className="btn btn-secondary !w-auto px-4 cursor-pointer">
                  {uploading ? '올리는 중…' : draft.image_url ? '바꾸기' : '사진 선택'}
                  <input type="file" accept="image/*" className="sr-only" onChange={uploadPhoto} disabled={uploading} />
                </label>
                {draft.image_url && (
                  <button type="button" className="text-caption font-semibold text-text-3" onClick={() => setDraft({ ...draft, image_url: '' })}>
                    빼기
                  </button>
                )}
              </div>
            </div>
            <div>
              <label className="field-label" htmlFor="rv-body">
                후기 내용
              </label>
              <textarea
                id="rv-body"
                className="field !h-28 py-3 resize-none"
                maxLength={1000}
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                placeholder="예) 껍질째 먹었는데 달고 아삭해요."
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="field-label" htmlFor="rv-author">
                  작성자 표시
                </label>
                <input
                  id="rv-author"
                  className="field"
                  maxLength={30}
                  value={draft.author_name}
                  onChange={(e) => setDraft({ ...draft, author_name: e.target.value })}
                  placeholder="예) 김○○"
                />
              </div>
              <div>
                <label className="field-label" htmlFor="rv-product">
                  상품 <span className="font-normal text-text-4">선택</span>
                </label>
                <input
                  id="rv-product"
                  className="field"
                  list="rv-product-names"
                  maxLength={80}
                  value={draft.product_name}
                  onChange={(e) => setDraft({ ...draft, product_name: e.target.value })}
                  placeholder="라이브러리 상품명"
                />
                <datalist id="rv-product-names">
                  {names.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </div>
            </div>
            <p className="text-micro text-text-3">상품명을 라이브러리 이름과 똑같이 넣으면, 그 상품 카드에 후기 수가 보여요.</p>
            <label className="flex items-center justify-between h-12 px-1 text-body font-medium text-text">
              손님 화면에 보이기
              <input type="checkbox" className="w-6 h-6 accent-[#1F5C3F]" checked={draft.is_visible} onChange={(e) => setDraft({ ...draft, is_visible: e.target.checked })} />
            </label>
            {draft.id && (
              <button type="button" onClick={remove} disabled={busy} className="w-full h-11 text-body font-semibold text-danger">
                후기 삭제
              </button>
            )}
          </form>
        </Sheet>
      )}
    </>
  )
}
