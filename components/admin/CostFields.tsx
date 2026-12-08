'use client'

import type { TaxType } from '@/types'
import { digits } from '@/lib/admin-ui'

/** 과세 / 면세 선택 (둘 다 항상 보여서 지금 무엇인지 바로 알 수 있어요) */
export function TaxToggle({
  value,
  onChange,
  label = '과세 구분',
}: {
  value: TaxType
  onChange: (v: TaxType) => void
  label?: string
}) {
  const opt = (v: TaxType, text: string, on: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={value === v}
      onClick={() => onChange(v)}
      className={`flex-1 h-10 rounded-[10px] text-body font-semibold transition-colors ${value === v ? on : 'text-text-3'}`}
    >
      {text}
    </button>
  )
  return (
    <div role="radiogroup" aria-label={label} className="flex h-12 p-1 rounded-xl bg-fill">
      {opt('taxable', '과세', 'bg-dark text-white')}
      {opt('exempt', '면세', 'bg-accent text-white')}
    </div>
  )
}

/** 매입가(원) + 과세/면세 한 줄. compact는 목록 안(선택한 상품)에서 쓰는 작은 버전 */
export function CostTaxFields({
  idPrefix,
  cost,
  tax,
  onCost,
  onTax,
  costLabel = '매입가(원)',
  compact = false,
  hint = true,
}: {
  idPrefix: string
  cost: string
  tax: TaxType
  onCost: (v: string) => void
  onTax: (v: TaxType) => void
  costLabel?: string
  compact?: boolean
  hint?: boolean
}) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 items-end">
        <label className={compact ? 'text-micro font-semibold text-text-3' : 'field-label'} htmlFor={`${idPrefix}-cost`}>
          {costLabel}
        </label>
        <span className={compact ? 'text-micro font-semibold text-text-3' : 'field-label'}>과세 구분</span>
        <input
          id={`${idPrefix}-cost`}
          className={`field num ${compact ? '!min-h-11 !py-2' : ''}`}
          inputMode="numeric"
          value={cost}
          onChange={(e) => onCost(digits(e.target.value))}
          placeholder="1개당"
        />
        <div className={compact ? '[&>div]:!h-11 [&_button]:!h-9' : ''}>
          <TaxToggle value={tax} onChange={onTax} />
        </div>
      </div>
      {hint && (
        <p className="mt-1.5 text-micro text-text-3 leading-4">
          {tax === 'exempt' ? '면세: 가공하지 않은 농·수·축산물 등, 부가세 없음' : '과세: 부가세 10% 포함 가격으로 계산해요'}
        </p>
      )}
    </div>
  )
}
