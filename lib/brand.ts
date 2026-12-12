// 손님 화면 브랜드 도우미: 표시용 상품명, 카테고리 추정, 안전한 이미지 주소

export type ProductCategory = 'fruit' | 'veg' | 'side' | 'etc'

export const CATEGORY_LABEL: Record<ProductCategory, { short: string; corner: string }> = {
  fruit: { short: '과일', corner: '과일' },
  veg: { short: '채소', corner: '채소' },
  side: { short: '반찬', corner: '반찬·밀키트' },
  etc: { short: '기타', corner: 'FRESH FARM' },
}

/** 홈 카테고리 칩 순서 (기타는 해당 상품이 있을 때만 보여요) */
export const CATEGORY_ORDER: { key: ProductCategory; label: string }[] = [
  { key: 'fruit', label: '과일' },
  { key: 'veg', label: '채소' },
  { key: 'side', label: '반찬·밀키트' },
  { key: 'etc', label: '기타' },
]

// 한 글자 이름(배·감·무·파)은 다른 단어 안에 섞이기 쉬워서, 따로 떨어져 있을 때만 인정해요.
const B = '(?:^|[\\s·,/()\\[\\]])'
const E = '(?:$|[\\s·,/()\\[\\]\\d])'
const SIDE = /반찬|밀키트|볶음|무침|조림|나물|김치|겉절이|장아찌|젓갈|찌개|전골|국거리|도시락|어묵|떡볶이|불고기|제육|잡채|계란말이|두부|만두|수육|샐러드/
const FRUIT = new RegExp(
  '사과|부사|홍로|감귤|귤|한라봉|천혜향|레드향|황금향|오렌지|자몽|레몬|라임|딸기|포도|샤인머스캣|머스캣|거봉|복숭아|천도|자두|체리|블루베리|키위|참외|수박|멜론|바나나|망고|파인애플|홍시|곶감|단감|대봉|석류|무화과|아보카도|용과|과일|' +
    B + '배' + E + '|신고배|' + B + '감' + E,
)
const VEG = new RegExp(
  '배추|양배추|시금치|상추|깻잎|오이|애호박|단호박|호박|당근|양파|대파|쪽파|마늘|생강|고추|청양|피망|파프리카|브로콜리|양상추|케일|버섯|표고|느타리|팽이|새송이|감자|고구마|토마토|가지|콩나물|숙주|부추|미나리|연근|우엉|옥수수|채소|야채|쌈|' +
    B + '무' + E + '|' + B + '파' + E,
)

/** 상품명(+설명)으로 카테고리를 추정해요. 반찬 → 과일 → 채소 순서로 봐요 */
export function inferCategory(name: string | null | undefined, extra?: string | null): ProductCategory {
  const text = `${name || ''} ${extra || ''}`
  if (SIDE.test(text)) return 'side'
  if (FRUIT.test(text)) return 'fruit'
  if (VEG.test(text)) return 'veg'
  return 'etc'
}

/** 손님에게 보여줄 상품명: 앞에 붙은 [테스트]·(TEST) 같은 표시는 숨겨요 */
export function displayName(name: string | null | undefined) {
  const raw = (name || '').trim()
  const clean = raw.replace(/^(?:\s*[[(【]\s*(?:테스트|test)\s*[\])】]\s*)+/i, '').trim()
  return clean || raw
}

/** 중량 · 구성 한 줄 ("1.5kg · 5~6입") */
export function specLine(weight?: string | null, composition?: string | null) {
  return [weight, composition].map((s) => (s || '').trim()).filter(Boolean).join(' · ')
}

const SUPABASE_ORIGIN = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').origin
  } catch {
    return ''
  }
})()

/**
 * CSP(img-src)가 허용하는 주소만 그대로 써요: 우리 사이트(/...), Supabase 저장소, data:/blob:.
 * 그 밖의 외부 주소는 어차피 막히니까 요청하지 않고 바로 폴백을 보여줘요.
 */
export function safeImageSrc(src: string | null | undefined): string | null {
  const s = (src || '').trim()
  if (!s) return null
  if (s.startsWith('/') && !s.startsWith('//')) return s
  if (s.startsWith('data:image/') || s.startsWith('blob:')) return s
  try {
    const u = new URL(s)
    if (SUPABASE_ORIGIN && u.origin === SUPABASE_ORIGIN) return s
  } catch {
    return null
  }
  return null
}
