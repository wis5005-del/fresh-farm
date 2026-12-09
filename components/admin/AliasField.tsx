'use client'

import { useState } from 'react'
import { CloseIcon } from '../Icons'

/** 카톡 주문 별칭 입력: 쉼표나 Enter로 추가, × 로 삭제 */
export function AliasField({
  id,
  value,
  onChange,
  label = '카톡 별칭',
  placeholder = '예) 당근, 햇당근',
  hint = '카톡방에서 손님이 이 상품을 부르는 이름이에요. 쉼표로 여러 개 넣을 수 있어요.',
}: {
  id: string
  value: string[]
  onChange: (v: string[]) => void
  label?: string
  placeholder?: string
  hint?: string | null
}) {
  const [text, setText] = useState('')
  const commit = (raw: string) => {
    const parts = raw.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)
    if (parts.length === 0) return
    const next = [...value]
    for (const p of parts) if (!next.some((x) => x.replace(/\s/g, '') === p.replace(/\s/g, ''))) next.push(p.slice(0, 40))
    onChange(next.slice(0, 30))
    setText('')
  }
  return (
    <div>
      <label className="field-label" htmlFor={id}>
        {label} <span className="font-normal text-text-4">선택</span>
      </label>
      <div className="field !h-auto min-h-12 flex flex-wrap items-center gap-1.5 !py-2" onClick={() => document.getElementById(id)?.focus()}>
        {value.map((a) => (
          <span key={a} className="inline-flex items-center gap-1 h-8 pl-3 pr-1.5 rounded-full bg-accent-soft text-caption font-semibold text-accent">
            {a}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onChange(value.filter((x) => x !== a))
              }}
              className="w-6 h-6 grid place-items-center rounded-full"
              aria-label={a + ' 삭제'}
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          onChange={(e) => (/[,\n]/.test(e.target.value) ? commit(e.target.value) : setText(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit(text)
            } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1))
          }}
          onBlur={() => commit(text)}
          placeholder={value.length ? '' : placeholder}
          className="flex-1 min-w-[6rem] h-8 bg-transparent outline-none text-body text-text placeholder:text-text-4"
        />
      </div>
      {hint && <p className="mt-1.5 text-micro text-text-3 leading-4">{hint}</p>}
    </div>
  )
}
