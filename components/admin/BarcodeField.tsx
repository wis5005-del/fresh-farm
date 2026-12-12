'use client'

/**
 * 바코드 입력 (선택). 스캐너로 찍으면 끝에 Enter가 붙는데, 폼이 저장되지 않도록 막습니다.
 * 비워 두면 바코드 없음(null)으로 저장돼요.
 */
export function BarcodeField({
  id,
  value,
  onChange,
  hint = '스캐너로 찍거나 숫자를 입력하세요. 키오스크에서 이 바코드로 상품을 찾아요.',
}: {
  id: string
  value: string
  onChange: (v: string) => void
  hint?: string | null
}) {
  const invalid = value.trim() !== '' && !/^[0-9A-Za-z._-]{1,64}$/.test(value.trim())
  return (
    <div>
      <label className="field-label" htmlFor={id}>
        바코드 <span className="font-normal text-text-4">선택</span>
      </label>
      <div className="relative">
        <input
          id={id}
          className={`field num tracking-wide ${value ? 'pr-16' : ''}`}
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[\u0000-\u001F\u007F]/g, '').slice(0, 64))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault()
          }}
          inputMode="numeric"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="예) 8801234567890"
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-hint`}
          data-testid="barcode-input"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-9 px-3 rounded-lg text-caption font-semibold text-text-3"
          >
            지우기
          </button>
        )}
      </div>
      <p id={`${id}-hint`} className={`mt-1.5 text-micro leading-4 ${invalid ? 'text-danger' : 'text-text-3'}`}>
        {invalid ? '영문·숫자만 입력할 수 있어요 (공백 없이 64자까지)' : hint}
      </p>
    </div>
  )
}
