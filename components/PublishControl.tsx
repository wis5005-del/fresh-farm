'use client'

import { isScheduledFuture, isoToKstInput, kstInputToISO } from '@/lib/kst'

export type PublishValue = {
  mode: 'now' | 'scheduled'
  /** 'YYYY-MM-DDTHH:mm' (한국 시간) */
  at: string
}

export const PUBLISH_NOW: PublishValue = { mode: 'now', at: '' }

/** DB 값(ISO | null) → 컨트롤 값 */
export function publishFromISO(iso: string | null | undefined): PublishValue {
  return iso ? { mode: 'scheduled', at: isoToKstInput(iso) } : PUBLISH_NOW
}

/** 컨트롤 값 → DB 값. 예약인데 시간이 비어 있으면 undefined(= 아직 입력 안 됨) */
export function publishToISO(v: PublishValue): string | null | undefined {
  if (v.mode === 'now') return null
  return kstInputToISO(v.at) ?? undefined
}

export function publishInvalid(v: PublishValue): boolean {
  return v.mode === 'scheduled' && publishToISO(v) === undefined
}

/**
 * 공개 시간 선택: "바로 공개" 또는 "예약"(한국 시간 날짜·시간)
 * saleDate: 예약으로 바꿀 때 기본으로 채울 날짜 (그날 오전 9시)
 */
export function PublishControl({
  value,
  onChange,
  saleDate,
  label = '',
}: {
  value: PublishValue
  onChange: (v: PublishValue) => void
  saleDate: string
  label?: string
}) {
  const iso = value.mode === 'scheduled' ? kstInputToISO(value.at) : null
  const past = !!iso && !isScheduledFuture(iso)

  return (
    <div>
      {label && (
        <p className="field-label">
          {label} <span className="font-normal text-text-4">(한국 시간)</span>
        </p>
      )}
      <div className="grid grid-cols-2 p-1 rounded-xl bg-fill" role="radiogroup" aria-label={label}>
        {(
          [
            ['now', '바로 공개'],
            ['scheduled', '예약'],
          ] as const
        ).map(([k, text]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value.mode === k}
            onClick={() =>
              onChange(
                k === 'now'
                  ? PUBLISH_NOW
                  : { mode: 'scheduled', at: value.at || `${saleDate || ''}T09:00` }
              )
            }
            className={`h-10 rounded-lg text-body font-semibold transition-colors ${
              value.mode === k ? 'bg-surface text-text shadow-[0_1px_2px_rgba(0,0,0,0.06)]' : 'text-text-3'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
      {value.mode === 'scheduled' && (
        <div className="mt-2 fade-up">
          <input
            type="datetime-local"
            className="field num"
            value={value.at}
            onChange={(e) => onChange({ mode: 'scheduled', at: e.target.value })}
            aria-label="공개할 날짜와 시간"
            required
          />
          <p className={`mt-1.5 text-micro ${past ? 'text-danger' : 'text-text-3'}`}>
            {past
              ? '이미 지난 시간이라 등록하면 바로 공개돼요.'
              : '이 시간에 고객 화면에 자동으로 나타나요.'}
          </p>
        </div>
      )}
    </div>
  )
}
