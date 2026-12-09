'use client'

import { useState } from 'react'
import type { ProductDetails, StorageType } from '@/types'
import { digits } from '@/lib/admin-ui'

/** 관리자 입력용 상세 정보 (모두 문자열, 빈 칸 = 없음) */
export type DetailDraft = {
  storage_type: '' | StorageType
  storage_note: string
  origin: string
  origin_note: string
  weight: string
  composition: string
  shelf_life_days: string
  expiry_note: string
}

export const emptyDetails = (): DetailDraft => ({
  storage_type: '',
  storage_note: '',
  origin: '',
  origin_note: '',
  weight: '',
  composition: '',
  shelf_life_days: '',
  expiry_note: '',
})

export function detailsFrom(p: ProductDetails | null | undefined): DetailDraft {
  return {
    storage_type: p?.storage_type ?? '',
    storage_note: p?.storage_note ?? '',
    origin: p?.origin ?? '',
    origin_note: p?.origin_note ?? '',
    weight: p?.weight ?? '',
    composition: p?.composition ?? '',
    shelf_life_days: p?.shelf_life_days != null ? String(p.shelf_life_days) : '',
    expiry_note: p?.expiry_note ?? '',
  }
}

/** API로 보낼 값 (빈 칸은 null) */
export function detailsPayload(d: DetailDraft): Required<ProductDetails> {
  const t = (s: string) => s.trim() || null
  return {
    storage_type: d.storage_type || null,
    storage_note: t(d.storage_note),
    origin: t(d.origin),
    origin_note: t(d.origin_note),
    weight: t(d.weight),
    composition: t(d.composition),
    shelf_life_days: d.shelf_life_days === '' ? null : Number(d.shelf_life_days),
    expiry_note: t(d.expiry_note),
  }
}

/** 저장된 상품/템플릿의 상세 정보를 그대로 옮겨 담을 때 */
export function copyDetails(p: ProductDetails): Required<ProductDetails> {
  return detailsPayload(detailsFrom(p))
}

const hasAny = (d: DetailDraft) => Object.values(d).some((v) => v !== '')

const STORAGE_OPTS: [DetailDraft['storage_type'], string][] = [
  ['', '없음'],
  ['cold', '냉장'],
  ['frozen', '냉동'],
  ['room', '실온'],
]

/** 상품 상세 정보 입력 (접힘/펼침) — 손님 상세 화면에 보여요 */
export function DetailFields({ value, onChange, idPrefix }: { value: DetailDraft; onChange: (v: DetailDraft) => void; idPrefix: string }) {
  const [open, setOpen] = useState(() => hasAny(value))
  const set = (patch: Partial<DetailDraft>) => onChange({ ...value, ...patch })
  const id = (k: string) => `${idPrefix}-${k}`

  return (
    <div className="rounded-[14px] bg-bg">
      <button
        type="button"
        className="w-full flex items-center justify-between px-4 h-12 text-body font-semibold"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span>
          상세 정보 <span className="font-normal text-text-4">선택 · 보관·원산지·중량·소비기한</span>
        </span>
        <span className="text-text-3 text-caption">{open ? '접기' : hasAny(value) ? '입력됨' : '펼치기'}</span>
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-4">
          <div>
            <p className="field-label">보관 방법</p>
            <div role="radiogroup" aria-label="보관 방법" className="grid grid-cols-4 h-12 p-1 rounded-xl bg-fill">
              {STORAGE_OPTS.map(([v, label]) => (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={value.storage_type === v}
                  onClick={() => set({ storage_type: v })}
                  className={`h-10 rounded-[10px] text-body font-semibold ${
                    value.storage_type === v ? (v === 'frozen' ? 'bg-dark text-white' : v ? 'bg-accent text-white' : 'bg-surface text-text') : 'text-text-3'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              id={id('storage-note')}
              aria-label="보관 안내"
              className="field mt-2"
              value={value.storage_note}
              onChange={(e) => set({ storage_note: e.target.value })}
              placeholder="안내 (비우면 기본 문구) 예) 0~5℃에서 보관하세요"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="field-label" htmlFor={id('origin')}>
                원산지
              </label>
              <input id={id('origin')} className="field" value={value.origin} onChange={(e) => set({ origin: e.target.value })} placeholder="예) 경북 영주" />
            </div>
            <div>
              <label className="field-label" htmlFor={id('origin-note')}>
                원산지 보조
              </label>
              <input id={id('origin-note')} className="field" value={value.origin_note} onChange={(e) => set({ origin_note: e.target.value })} placeholder="예) 국산" />
            </div>
            <div>
              <label className="field-label" htmlFor={id('weight')}>
                중량
              </label>
              <input id={id('weight')} className="field" value={value.weight} onChange={(e) => set({ weight: e.target.value })} placeholder="예) 1.5kg" />
            </div>
            <div>
              <label className="field-label" htmlFor={id('composition')}>
                구성
              </label>
              <input id={id('composition')} className="field" value={value.composition} onChange={(e) => set({ composition: e.target.value })} placeholder="예) 5~6입" />
            </div>
            <div>
              <label className="field-label" htmlFor={id('shelf')}>
                소비기한(일)
              </label>
              <input
                id={id('shelf')}
                className="field num"
                inputMode="numeric"
                value={value.shelf_life_days}
                onChange={(e) => set({ shelf_life_days: digits(e.target.value).slice(0, 4) })}
                placeholder="판매일 + N일"
              />
            </div>
            <div>
              <label className="field-label" htmlFor={id('expiry-note')}>
                소비기한 안내
              </label>
              <input id={id('expiry-note')} className="field" value={value.expiry_note} onChange={(e) => set({ expiry_note: e.target.value })} placeholder="예) 수령 후 7일 이내" />
            </div>
          </div>
          <p className="text-micro text-text-3">소비기한(일)을 넣으면 손님 화면에 판매일 기준 날짜(예: 2026.12.16까지)로 보여요.</p>
        </div>
      )}
    </div>
  )
}
