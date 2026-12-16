/**
 * 한국어 조사 자동 선택.
 * 단어의 마지막 글자가 한글 음절이면 받침에 따라 조사를 고르고,
 * 영문·숫자·기호로 끝나거나 비어 있으면 "을(를)"처럼 둘 다 적은 형태를 돌려줘요.
 *
 *   josa('딸기', '을/를')  → '를'   (딸기를)
 *   josa('수박', '을/를')  → '을'   (수박을)
 *   josa('서울', '으로/로') → '로'   (ㄹ 받침은 '로')
 *   josa('사과 1kg', '을/를') → '을(를)'
 */
export type JosaPair = '을/를' | '이/가' | '은/는' | '과/와' | '으로/로'

const BOTH: Record<JosaPair, string> = {
  '을/를': '을(를)',
  '이/가': '이(가)',
  '은/는': '은(는)',
  '과/와': '과(와)',
  '으로/로': '(으)로',
}

export function josa(word: string | null | undefined, pair: JosaPair): string {
  const w = (word ?? '').trim().replace(/[\s'"’”’)\]}】」』>]+$/u, '')
  const last = w.charAt(w.length - 1)
  const code = last ? last.charCodeAt(0) : -1
  if (code < 0xac00 || code > 0xd7a3) return BOTH[pair]
  const jong = (code - 0xac00) % 28 // 0 = 받침 없음, 8 = ㄹ
  const hasJong = jong !== 0
  const [withJong, withoutJong] = pair.split('/') as [string, string]
  if (pair === '으로/로') return hasJong && jong !== 8 ? '으로' : '로'
  return hasJong ? withJong : withoutJong
}

/** 단어 + 조사 */
export function withJosa(word: string | null | undefined, pair: JosaPair): string {
  return (word ?? '') + josa(word, pair)
}
