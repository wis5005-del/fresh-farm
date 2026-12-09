// 카카오톡 오픈채팅 주문 문장 해석 (규칙 기반 · 서버/브라우저 공용 · 외부 의존성 없음)
// 원칙: 확실한 것만 주문으로. 조금이라도 애매하면 검수함(review)으로 보내고 이유를 남깁니다. 절대 추측하지 않습니다.

export type ProductState = 'ok' | 'sold_out' | 'not_published' | 'inactive'
export type ParserProduct = {
  id: string
  name: string
  aliases?: string[] | null
  state: ProductState
  stock?: number
}
export type LineOp = 'add' | 'sub' | 'set' | 'remove'
export type ParseLine = {
  product_id: string
  product_name: string
  op: LineOp
  /** remove일 때는 0 */
  qty: number
  /** 메시지에서 상품으로 알아본 글자 */
  matched: string
  /** name=상품명, alias=별칭, word=상품명 속 낱말 */
  via: 'name' | 'alias' | 'word'
}
export type ReviewCode =
  | 'unknown_product'
  | 'ambiguous_product'
  | 'no_quantity'
  | 'quantity_unclear'
  | 'quantity_large'
  | 'question'
  | 'code_conflict'
  | 'no_product'
  | 'sold_out'
  | 'not_published'
  | 'inactive'
  | 'mixed_ops'
export type ParseResult =
  | { kind: 'order'; lines: ParseLine[]; cancelAll: boolean; code: string | null; codeFrom: 'text' | 'nickname' | null; notes: string[] }
  | { kind: 'review'; code_: ReviewCode; reason: string; lines: ParseLine[]; code: string | null; codeFrom: 'text' | 'nickname' | null; hint?: string }
  | { kind: 'ignore'; reason: string }

export type ParseOptions = {
  products: ParserProduct[]
  /** 매니저 닉네임(정규화 비교) → 무시 */
  managers?: string[]
  /** 이보다 큰 수량은 검수 (기본 30) */
  maxQty?: number
}

export const REVIEW_LABEL: Record<ReviewCode, string> = {
  unknown_product: '모르는 상품',
  ambiguous_product: '여러 상품과 맞음',
  no_quantity: '수량 없음',
  quantity_unclear: '수량·번호 불분명',
  quantity_large: '수량이 많음',
  question: '질문 같음',
  code_conflict: '번호가 여러 개',
  no_product: '상품 없음',
  sold_out: '품절',
  not_published: '공개 전 상품',
  inactive: '판매 안 하는 상품',
  mixed_ops: '추가·취소가 섞임',
}

// ───────── 정규화 ─────────
/** 비교용: 소문자, 공백·기호 제거 */
export function norm(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u200b\u00a0]+/g, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

/** 닉네임에서 번호(4자리)를 뺀 부분 */
export function nicknameBase(sender: string): string {
  const s = sender.normalize('NFKC').trim()
  const n = norm(s.replace(/(^|[^\d])(\d{4})(?!\d)/g, '$1'))
  return n || norm(s)
}

/** 닉네임 끝(또는 앞)의 숫자 4자리 */
export function codeFromNickname(sender: string): string | null {
  const s = sender.normalize('NFKC').trim()
  const tail = /(?:^|[^\d])(\d{4})\s*[)\]]?\s*$/.exec(s)
  if (tail) return tail[1]
  const head = /^\s*[(\[]?(\d{4})(?!\d)/.exec(s)
  return head ? head[1] : null
}

export function customerKey(code: string | null, sender: string): string {
  return (code ?? '') + '|' + nicknameBase(sender)
}

// ───────── 낱말 사전 ─────────
const UNIT = '(?:개|팩|봉지|봉|박스|상자|통|묶음|단|송이|세트|set|ea|ea\\.|구|망|포기|kg|키로|그램|g|병|캔|판|줄|마리|장|접시|인분|알|덩이|봉다리)'
const KNUM: Record<string, number> = {
  한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10,
}
const KNUM_RE = '(하나|다섯|여섯|일곱|여덟|아홉|한|두|둘|세|셋|네|넷|열)'
const CANCEL_RE = /(취소|빼\s*주세요|빼\s*줘|빼\s*주실|빼요|빼\s*주|빼\s*고|빼기|삭제|캔슬|안\s*살게|없던\s*걸로|못\s*가지러|안\s*할게|안할래)/
const ADD_RE = /(추가|더\s*주세요|더\s*요|더\s*할게|하나\s*더|\d+\s*개?\s*더|더\s*주문|더\s*살게)/
const SET_RE = /((으로|로)\s*(변경|수정|바꿔|바꿀|해\s*주세요|할게요)|변경|수정)/
// 손님 말투에 흔한, 상품이 아닌 낱말
const FILLER = new Set(
  (
    '주세요 주문 주문요 주문이요 주문합니다 주문할게요 부탁 부탁드려요 부탁해요 부탁드립니다 할게요 할께요 해요 해주세요 요 이요 입니다 ' +
    '추가 추가요 추가할게요 추가해주세요 취소 취소요 취소할게요 취소해주세요 빼주세요 변경 수정 그리고 랑 이랑 하고 와 과 각 씩 ' +
    '번호 픽업 픽업번호 감사 감사합니다 감사해요 고맙습니다 넵 네 넹 예 저 저는 저도 제 저요 저두 더 개 갯수 수량 총 전부 모두 다 ' +
    '사진 오늘 내일 지금 이따 예약 신청 신청합니다 구매 구매할게요 살게요 사요 콜 ㅋ ㅋㅋ ㅎㅎ ㅠㅠ 좋아요 맛있어요 혹시 남았나요 있나요 ' +
    '전체 다른거 다른것 아 앗 앞 뒤 위 아래 것 거 걸로 로 으로 은 는 이 가 을 를 도 만 에 에서 으로요 로요 개요 개씩 씩요 개만 ' +
    '하나만 하나요 둘요 셋요 박스요 팩요 봉요 만요 다요 한개 두개 세개 네개 한팩 두팩 한봉 두봉 한박스 두박스'
  ).split(/\s+/).map(norm)
)
// 상품명 안에서 단독 낱말로는 쓰지 않을 수식어
const WEAK_WORDS = new Set(
  '국내산 국산 제주 제주도 햇 유기농 무농약 친환경 특 특품 대 중 소 대과 중과 소과 왕 박스 세트 신선 프리미엄 산지 직송 산지직송 고당도 꿀 못난이 가정용 선물용 수입 미국산 칠레산 호주산 냉동 냉장 생 손질 국내'
    .split(/\s+/)
    .map(norm)
)

type Term = { key: string; product: ParserProduct; via: ParseLine['via'] }

function stripUnits(name: string) {
  return name
    .normalize('NFKC')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(new RegExp('\\d+(?:[.,]\\d+)?\\s*' + UNIT + '?(?:\\s*[x×*]\\s*\\d+\\s*' + UNIT + '?)?', 'gi'), ' ')
}

/** 상품 이름·별칭으로 찾기 사전 (긴 것 먼저) */
export function buildTerms(products: ParserProduct[]): Map<string, Term[]> {
  const map = new Map<string, Term[]>()
  const add = (raw: string, product: ParserProduct, via: Term['via']) => {
    const key = norm(raw)
    if (!key) return
    const list = map.get(key) ?? []
    if (!list.some((t) => t.product.id === product.id)) list.push({ key, product, via })
    else if (via !== 'word') {
      // 같은 상품의 더 강한 근거로 바꿈
      const i = list.findIndex((t) => t.product.id === product.id)
      if (list[i].via === 'word') list[i] = { key, product, via }
    }
    map.set(key, list)
  }
  for (const p of products) {
    add(p.name, p, 'name')
    const core = stripUnits(p.name)
    if (norm(core) && norm(core) !== norm(p.name)) add(core, p, 'name')
    for (const a of p.aliases ?? []) add(a, p, 'alias')
  }
  // 상품명 속 낱말 (2글자 이상, 숫자 없음, 수식어 아님) → 그 낱말을 가진 상품이 하나뿐일 때만
  const wordOwners = new Map<string, Set<string>>()
  const wordProduct = new Map<string, ParserProduct>()
  for (const p of products) {
    const words = stripUnits(p.name).split(/[\s/·,+&-]+/).map(norm).filter((w) => w.length >= 2 && !/\d/.test(w) && !WEAK_WORDS.has(w) && !FILLER.has(w))
    for (const w of new Set(words)) {
      const s = wordOwners.get(w) ?? new Set<string>()
      s.add(p.id)
      wordOwners.set(w, s)
      wordProduct.set(w + '\u0000' + p.id, p)
    }
  }
  for (const [w, owners] of wordOwners) {
    if (map.has(w)) continue
    for (const id of owners) add(w, wordProduct.get(w + '\u0000' + id)!, 'word')
  }
  return map
}

// ───────── 본문 준비: 압축 문자열(공백 제거)과 원래 위치 ─────────
type Compact = { s: string; pos: number[] }
function compact(text: string): Compact {
  let s = ''
  const pos: number[] = []
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (/[\s\u200b\u00a0]/.test(ch)) continue
    s += ch.toLowerCase()
    pos.push(i)
  }
  return { s, pos }
}
const FOLLOW_OK = new RegExp(
  '^(?:' + KNUM_RE.slice(1, -1) + '|' + UNIT.slice(3, -1) + '|랑|이랑|하고|도|만|요|는|은|이|가|를|을|추가|취소|더|각|씩|주세요|좀|변경|수정|빼|삭제|로|으로|와|과|그리고|또|부탁|할게|해주|해요|주문|입니다|이요)'
)
const isHangulOrLetter = (ch: string | undefined) => !!ch && /[\p{L}]/u.test(ch)

type Mention = { start: number; end: number; terms: Term[]; matched: string } // 원문 위치 [start, end)

function findMentions(text: string, terms: Map<string, Term[]>): Mention[] {
  // 원문 중 비교 가능한 글자만(문자·숫자) 압축해서 찾기
  const c = compact(text)
  const cs = c.s.normalize('NFKC')
  const keys = [...terms.keys()].sort((a, b) => b.length - a.length)
  const used = new Array(cs.length).fill(false)
  const found: Mention[] = []
  // 문자·숫자만 남긴 인덱스 (기호는 건너뜀)
  const idx: number[] = []
  let flat = ''
  for (let i = 0; i < cs.length; i++) {
    if (/[\p{L}\p{N}]/u.test(cs[i])) {
      flat += cs[i]
      idx.push(i)
    }
  }
  for (const key of keys) {
    let from = 0
    while (from <= flat.length - key.length) {
      const at = flat.indexOf(key, from)
      if (at < 0) break
      const a = idx[at]
      const b = idx[at + key.length - 1]
      let free = true
      for (let k = a; k <= b; k++) if (used[k]) free = false
      // 뒤에 다른 한글이 붙으면(예: '사과즙', '배달') 다른 낱말일 수 있어서 건너뜀. 수량·단위·조사·다른 상품 이름이 오면 허용
      if (free) {
        const rest = flat.slice(at + key.length)
        const next = rest[0]
        if (next && /[가-힣]/.test(next) && !FOLLOW_OK.test(rest) && !keys.some((k) => k.length >= 2 && rest.startsWith(k))) free = false
        if (key.length === 1 && isHangulOrLetter(flat[at - 1])) free = false
      }
      if (free) {
        for (let k = a; k <= b; k++) used[k] = true
        found.push({ start: c.pos[a], end: c.pos[b] + 1, terms: terms.get(key)!, matched: text.slice(c.pos[a], c.pos[b] + 1) })
      }
      from = at + 1
    }
  }
  return found.sort((x, y) => x.start - y.start)
}

// ───────── 수량 ─────────
type Qty = { qty: number; len: number } | { bad: 'long' | 'zero'; len: number } | null
function readQty(slice: string): Qty {
  const m = new RegExp('^[\\s:：=x×*\\-~,.]*(\\d+)\\s*(' + UNIT + ')?', 'i').exec(slice)
  if (m) {
    const n = Number(m[1])
    if (m[1].length >= 3 && !m[2]) return { bad: 'long', len: m[0].length }
    if (n === 0) return { bad: 'zero', len: m[0].length }
    return { qty: n, len: m[0].length }
  }
  const k = new RegExp('^[\\s:：=x×*\\-~,.]*' + KNUM_RE + '\\s*(' + UNIT + ')?', 'i').exec(slice)
  if (k) {
    const word = k[1]
    const hasUnit = !!k[2]
    const after = slice.slice(k[0].length)
    // '한','두','세','네'는 단위가 있거나 끝/공백/기호/조사일 때만 (예: '세트', '네모' 방지)
    if (['한', '두', '세', '네'].includes(word) && !hasUnit && /^[가-힣]/.test(after) && !/^(요|씩|만|더|추가|취소)/.test(after)) return null
    return { qty: KNUM[word], len: k[0].length }
  }
  return null
}

function eachQty(text: string): number | null {
  const m = new RegExp('각\\s*(\\d{1,2}|' + KNUM_RE.slice(1, -1) + ')\\s*' + UNIT + '?\\s*씩?').exec(text)
  if (m) return /^\d+$/.test(m[1]) ? Number(m[1]) : KNUM[m[1]]
  const s = new RegExp('(\\d{1,2}|' + KNUM_RE.slice(1, -1) + ')\\s*' + UNIT + '?\\s*씩').exec(text)
  if (s) return /^\d+$/.test(s[1]) ? Number(s[1]) : KNUM[s[1]]
  return null
}

// ───────── 번호(4자리) ─────────
function extractCodes(text: string): { text: string; codes: string[] } {
  const codes: string[] = []
  let out = text
  // 전화번호 → 뒤 4자리
  out = out.replace(/01[016789][-\s.]?\d{3,4}[-\s.]?(\d{4})/g, (_m, last: string) => {
    codes.push(last)
    return ' '
  })
  out = out.replace(/(^|[^\d:.,])(\d{4})(?![\d:]|\s*(?:원|won|g|그램|ml|kg|년))/gi, (m, pre: string, d: string) => {
    codes.push(d)
    return pre + ' '
  })
  return { text: out, codes }
}

const SYSTEM_RE = /^(사진(\s*\d+장)?|동영상|이모티콘|음성메시지|파일\s*:.*|삭제된 메시지입니다\.?|.+님이 들어왔습니다\.?|.+님이 나갔습니다\.?|.+님을 내보냈습니다\.?|.+님이 .+님을 초대했습니다\.?|샵검색\s*:.*|지도\s*:.*|투표\s*:.*|공지\s*:.*|https?:\/\/\S+)$/

/**
 * 메시지 하나 해석
 * @param text   채팅 내용
 * @param sender 보낸 사람 닉네임
 */
export function parseMessage(text: string, sender: string, opts: ParseOptions): ParseResult {
  const maxQty = opts.maxQty ?? 30
  const raw = (text || '').normalize('NFKC').replace(/\r/g, '').trim()
  if (!raw) return { kind: 'ignore', reason: '빈 메시지' }
  const managers = new Set((opts.managers ?? []).map(norm).filter(Boolean))
  if (managers.has(norm(sender)) || managers.has(nicknameBase(sender))) return { kind: 'ignore', reason: '매니저 메시지' }
  if (SYSTEM_RE.test(raw)) return { kind: 'ignore', reason: '사진·입장 등 안내 메시지' }

  // 번호
  const ex = extractCodes(raw)
  const textCodes = [...new Set(ex.codes)]
  const nickCode = codeFromNickname(sender)
  let code: string | null = null
  let codeFrom: 'text' | 'nickname' | null = null
  if (textCodes.length > 1) {
    return { kind: 'review', code_: 'code_conflict', reason: '번호가 여러 개예요: ' + textCodes.join(', '), lines: [], code: null, codeFrom: null }
  }
  if (textCodes.length === 1) {
    code = textCodes[0]
    codeFrom = 'text'
    if (nickCode && nickCode !== code) {
      return { kind: 'review', code_: 'code_conflict', reason: '닉네임 번호(' + nickCode + ')와 메시지 번호(' + code + ')가 달라요', lines: [], code, codeFrom }
    }
  } else if (nickCode) {
    code = nickCode
    codeFrom = 'nickname'
  }
  const body = ex.text
  const review = (code_: ReviewCode, reason: string, lines: ParseLine[] = [], hint?: string): ParseResult => ({
    kind: 'review', code_, reason, lines, code, codeFrom, ...(hint ? { hint } : {}),
  })

  const terms = buildTerms(opts.products)
  const mentions = findMentions(body, terms)
  const question = /[?？]|(남았나요|남았어요\?|있나요|있을까요|되나요|될까요|가능할까요|가능한가요|인가요|언제|몇\s*시|어디서|어디에|얼마예요|얼마에요|얼마인가요)/.test(body)
  const cancelWord = CANCEL_RE.test(body)

  if (mentions.length === 0) {
    const leftover = unknownWords(body, [])
    if (cancelWord && !question && leftover.length === 0 && !/\d/.test(body)) {
      // "취소할게요", "주문 취소" → 전체 취소
      return { kind: 'order', lines: [], cancelAll: true, code, codeFrom, notes: ['전체 취소'] }
    }
    if (leftover.length > 0) return review('unknown_product', '모르는 상품: ' + leftover.join(', '), [], leftover[0])
    if (/\d|한\s*개|하나/.test(body) || ADD_RE.test(body)) return review('no_product', '어떤 상품인지 없어요')
    if (cancelWord) return review('question', '취소 문의 같아요')
    return { kind: 'ignore', reason: question ? '질문·대화 (주문 아님)' : '대화 (주문 아님)' }
  }

  const each = eachQty(body)
  const notes: string[] = []
  const consumed: [number, number][] = []
  type Raw = { m: Mention; term: Term; qty: number | null; cancel: boolean; set: boolean; add: boolean }
  const raws: Raw[] = []
  for (let i = 0; i < mentions.length; i++) {
    const m = mentions[i]
    const nextStart = i + 1 < mentions.length ? mentions[i + 1].start : body.length
    const after = body.slice(m.end, nextStart)
    const before = i === 0 ? body.slice(0, m.start) : ''
    consumed.push([m.start, m.end])
    if (m.terms.length > 1) {
      return review('ambiguous_product', "'" + m.matched + "'이(가) 여러 상품과 맞아요: " + m.terms.map((t) => t.product.name).join(', '), [], m.matched)
    }
    const q = readQty(after)
    if (q && 'bad' in q) {
      return review('quantity_unclear', q.bad === 'zero' ? "'" + m.matched + "' 수량이 0이에요" : "'" + m.matched + "' 뒤 숫자가 수량인지 번호인지 모르겠어요")
    }
    if (q) consumed.push([m.end, m.end + q.len])
    const ctx = before + after
    raws.push({
      m,
      term: m.terms[0],
      qty: q ? q.qty : each,
      cancel: CANCEL_RE.test(ctx),
      set: SET_RE.test(ctx),
      add: ADD_RE.test(ctx),
    })
  }
  // 문장 끝/앞의 '취소', '로 변경'은 이유가 따로 없는 다른 상품에도 적용 (예: "당근1 딸기1 취소할게요")
  const anyCancel = raws.some((r) => r.cancel)
  const anySet = raws.some((r) => r.set && !r.cancel)
  if (anyCancel && raws.some((r) => !r.cancel && !r.add)) {
    // "당근1 딸기1 취소"처럼 모두 같은 꼴이면 전부 취소로, "당근1 딸기 취소"처럼 섞이면 검수
    const allQty = raws.every((r) => r.qty !== null)
    const noneQty = raws.every((r) => r.qty === null)
    if (!allQty && !noneQty) return review('mixed_ops', '추가인지 취소인지 섞여 있어요')
  }
  const lines: ParseLine[] = []
  for (const r of raws) {
    let op: LineOp
    if (r.cancel || (anyCancel && !r.add && !r.set)) op = r.qty === null ? 'remove' : 'sub'
    else if (r.set || (anySet && !r.add)) op = 'set'
    else op = 'add'
    if (op !== 'remove' && r.qty === null) {
      return review('no_quantity', "'" + r.m.matched + "' 수량이 없어요", lines, r.m.matched)
    }
    if (r.qty !== null && r.qty > maxQty) return review('quantity_large', "'" + r.m.matched + "' " + r.qty + '개는 확인이 필요해요')
    lines.push({ product_id: r.term.product.id, product_name: r.term.product.name, op, qty: op === 'remove' ? 0 : (r.qty as number), matched: r.m.matched, via: r.term.via })
  }

  // 상품이 아닌데 수량이 붙은 낱말 → 모르는 상품
  const leftover = unknownWords(body, consumed)
  if (leftover.length > 0) return review('unknown_product', '모르는 상품: ' + leftover.join(', '), lines, leftover[0])
  if (question) return review('question', '질문 같아요', lines)
  const ops = new Set(lines.map((l) => (l.op === 'sub' || l.op === 'remove' ? 'minus' : l.op)))
  if (ops.size > 1) return review('mixed_ops', '추가와 취소가 한 메시지에 섞여 있어요', lines)

  // 판매 상태 (늘리는 경우만)
  for (const l of lines) {
    if (l.op === 'sub' || l.op === 'remove') continue
    const p = opts.products.find((x) => x.id === l.product_id)!
    if (p.state === 'sold_out') return review('sold_out', l.product_name + ' 품절', lines)
    if (p.state === 'not_published') return review('not_published', l.product_name + ' 아직 공개 전', lines)
    if (p.state === 'inactive') return review('inactive', l.product_name + ' 판매 안 함', lines)
  }
  if (lines.some((l) => l.via === 'word')) notes.push('상품명 일부로 맞춤')
  return { kind: 'order', lines, cancelAll: false, code, codeFrom, notes }
}

/** 상품으로 못 알아본 '낱말+수량' (예: '사과2', '배 한개') */
function unknownWords(body: string, consumed: [number, number][]): string[] {
  let rest = ''
  for (let i = 0; i < body.length; i++) rest += consumed.some(([a, b]) => i >= a && i < b) ? ' ' : body[i]
  const out: string[] = []
  const re = new RegExp('(\\p{L}+?)\\s*(?:\\d{1,2}(?!\\d)|' + KNUM_RE + '\\s*' + UNIT + '|' + KNUM_RE + '(?=$|[\\s,./+&!~]|요|만|씩))', 'gu')
  let m: RegExpExecArray | null
  while ((m = re.exec(rest))) {
    const w = m[1]
    const n = norm(w)
    if (!n || FILLER.has(n) || /^(각|총|전|약|대략|오늘|내일)$/.test(n)) continue
    if (new RegExp('^' + UNIT + '$', 'i').test(n)) continue
    if (KNUM[n] !== undefined) continue
    // 'ㅇㅇ님' 같은 호칭·시간 표현 제외
    if (/(님|시|분|일|월|주|번째|차)$/.test(n)) continue
    out.push(w)
  }
  return [...new Set(out)]
}
