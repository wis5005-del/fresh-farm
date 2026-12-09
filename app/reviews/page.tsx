'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import type { Review } from '@/types'
import { PageHeader } from '@/components/PageHeader'
import { ReviewCard } from '@/components/ReviewCard'
import { ChatIcon } from '@/components/Icons'

const PAGE = 30
type Summary = { total: number; products: { name: string; count: number }[] }

function ReviewsContent() {
  const params = useSearchParams()
  const router = useRouter()
  const product = params.get('product') || ''
  const [summary, setSummary] = useState<Summary | null>(null)
  const [data, setData] = useState<{ key: string; rows: Review[]; done: boolean } | null>(null)
  const [more, setMore] = useState(false)

  useEffect(() => {
    let alive = true
    createClient()
      .rpc('public_review_summary')
      .then(({ data }) => {
        if (alive && data) setSummary(data as Summary)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    let alive = true
    createClient()
      .rpc('public_reviews', { p_product: product || null, p_limit: PAGE, p_offset: 0 })
      .then(({ data }) => {
        if (!alive) return
        const rows = (data as Review[]) || []
        setData({ key: product, rows, done: rows.length < PAGE })
      })
    return () => {
      alive = false
    }
  }, [product])

  async function loadMore() {
    if (!data || more) return
    setMore(true)
    const { data: rows } = await createClient().rpc('public_reviews', {
      p_product: product || null,
      p_limit: PAGE,
      p_offset: data.rows.length,
    })
    const next = (rows as Review[]) || []
    setData((d) => (d ? { ...d, rows: [...d.rows, ...next], done: next.length < PAGE } : d))
    setMore(false)
  }

  const loading = !data || data.key !== product
  const chips = summary?.products.slice(0, 12) ?? []
  const count = product ? (summary?.products.find((p) => p.name.toLowerCase() === product.toLowerCase())?.count ?? data?.rows.length ?? 0) : (summary?.total ?? 0)

  function pick(name: string) {
    router.replace(name ? `/reviews?product=${encodeURIComponent(name)}` : '/reviews', { scroll: false })
  }

  return (
    <main className="pb-16">
      <div className="container-narrow pt-5">
        <p className="text-title font-bold tracking-[-0.02em]">
          {summary ? (
            <>
              <span className="num">{count.toLocaleString()}</span>개의 후기
            </>
          ) : (
            <span className="inline-block h-7 w-32 rounded skeleton align-middle" />
          )}
        </p>
        <p className="mt-0.5 text-caption text-text-3">카카오톡 오픈채팅 후기 중 직접 골라 올려요.</p>
      </div>

      {chips.length > 0 && (
        <div className="container-narrow !px-0">
          <div className="mt-4 px-5 flex gap-2 overflow-x-auto no-scrollbar" role="tablist" aria-label="상품별 후기">
            {[{ name: '', count: summary?.total ?? 0 }, ...chips].map((c) => {
              const on = c.name.toLowerCase() === product.toLowerCase()
              return (
                <button
                  key={c.name || '전체'}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => pick(c.name)}
                  className={`flex-none h-[34px] px-3.5 rounded-full text-caption font-medium whitespace-nowrap ${
                    on ? 'bg-dark text-white' : 'bg-surface text-text-2 shadow-[inset_0_0_0_1px_var(--line)]'
                  }`}
                >
                  {c.name || '전체'}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="container-narrow pt-4">
        {loading ? (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-[16px] overflow-hidden">
                <div className="aspect-square skeleton" />
                <div className="h-24 skeleton mt-1" />
              </div>
            ))}
          </div>
        ) : data.rows.length === 0 ? (
          <div className="card py-16 px-6 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-fill grid place-items-center text-text-3">
              <ChatIcon className="w-6 h-6" strokeWidth={1.5} />
            </div>
            <p className="mt-3 text-headline font-semibold">아직 올라온 후기가 없어요</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {data.rows.map((r) => (
                <ReviewCard key={r.id} review={r} square />
              ))}
            </div>
            {!data.done && (
              <button type="button" className="btn btn-secondary mt-6" onClick={loadMore} disabled={more}>
                {more ? '불러오는 중…' : '후기 더 보기'}
              </button>
            )}
          </>
        )}
      </div>
    </main>
  )
}

export default function ReviewsPage() {
  return (
    <div className="min-h-screen bg-bg">
      <PageHeader title="고객 후기" />
      <Suspense fallback={null}>
        <ReviewsContent />
      </Suspense>
    </div>
  )
}
