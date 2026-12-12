'use client'

import { useCallback, useEffect, useRef } from 'react'
import { BrandMark } from './Brand'

/** sessionStorage 키 — layout.tsx의 인라인 스크립트와 같은 값이어야 해요 */
export const INTRO_SEEN_KEY = 'ff_intro_seen'
const SHOW_MS = 2500
const LEAVE_MS = 450

/**
 * 시작화면 (B안 · 웜 페이퍼 포토 에디토리얼)
 * - 홈(/)에 처음 들어온 브라우저 세션에서 한 번만 보여요. 표시 여부는 layout.tsx의 인라인 스크립트가
 *   첫 화면을 그리기 전에 <html data-intro="1">로 정해서, 깜빡임 없이 보이거나 아예 안 보여요.
 * - 약 2.5초 뒤 위로 부드럽게 밀리며 사라지고, 화면 어디든 누르면 바로 넘어가요.
 * - 움직임 줄이기 설정이면 짧은 페이드만 써요 (globals.css).
 */
export function IntroSplash() {
  const rootRef = useRef<HTMLDivElement>(null)
  const dateRef = useRef<HTMLSpanElement>(null)
  const leftRef = useRef(false)

  const leave = useCallback(() => {
    if (leftRef.current) return
    leftRef.current = true
    const html = document.documentElement
    if (!html.hasAttribute('data-intro')) return
    html.setAttribute('data-intro', 'leaving')
    window.setTimeout(() => html.removeAttribute('data-intro'), LEAVE_MS)
  }, [])

  useEffect(() => {
    const html = document.documentElement
    if (html.getAttribute('data-intro') !== '1') return
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, '1')
    } catch {
      /* 시크릿 모드 등 저장소를 못 쓰면 그냥 넘어가요 */
    }
    if (dateRef.current) {
      const d = new Date()
      const p = (n: string) => n.padStart(2, '0')
      const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit' }).formatToParts(d)
      const g = (t: string) => f.find((x) => x.type === t)?.value || ''
      dateRef.current.textContent = `${p(g('month'))}.${p(g('day'))}`
    }
    // 진행 바는 첫 화면이 그려질 때부터 차오르므로, 그만큼 뺀 시간만 기다려요
    const wait = Math.max(500, SHOW_MS + 150 - performance.now())
    const t = window.setTimeout(leave, wait)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') leave()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(t)
      document.removeEventListener('keydown', onKey)
    }
  }, [leave])

  return (
    <div ref={rootRef} className="ff-intro" onClick={leave} role="dialog" aria-modal="true" aria-label="프레시팜 시작화면">
      <div className="ff-intro-inner">
        <div className="ff-intro-top">
          <BrandMark size={34} />
          <p className="ff-intro-kicker">FRESH FARM · DAILY PICKUP</p>
        </div>

        <div className="ff-intro-stage">
          <span className="ff-intro-idx ff-intro-idx-l" aria-hidden="true">
            TODAY · <span ref={dateRef} />
          </span>
          <span className="ff-intro-idx ff-intro-idx-r" aria-hidden="true">
            DAILY · FRESH PICKUP
          </span>
          <div className="ff-intro-frame">
            <img src="/images/intro-tomato.jpg" alt="" width={600} height={600} fetchPriority="high" />
          </div>
          <span className="ff-intro-tag">
            <i aria-hidden="true" />
            오늘 아침 입고 · 당일 픽업
          </span>
        </div>

        <p className="ff-intro-copy">
          매일 아침,
          <br />
          <em>동네에서 만나는 신선함</em>
        </p>

        <div className="ff-intro-bot">
          <div className="ff-intro-prog" aria-hidden="true">
            <i />
          </div>
          <p className="ff-intro-auto">잠시 후 주문 화면으로 이동해요</p>
          <button type="button" className="ff-intro-tap" onClick={leave}>
            터치하여 오늘의 상품 보기
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}
