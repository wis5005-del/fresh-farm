// 카카오톡 대화 내보내기/복사 텍스트 → 메시지 목록 (PC·안드로이드·아이폰·CSV · 외부 의존성 없음)
export type ExportMessage = { sender: string; text: string; sentAt: string | null; line: number }
export type ExportResult = { room: string | null; messages: ExportMessage[]; skipped: number; format: string }

/** KST 날짜·시각 → ISO (UTC) */
function kstIso(y: number, mo: number, d: number, h: number, mi: number, s = 0): string {
  return new Date(Date.UTC(y, mo - 1, d, h - 9, mi, s)).toISOString()
}
function to24(ampm: string | undefined, h: number) {
  if (!ampm) return h
  const pm = /오후|pm/i.test(ampm)
  if (pm && h < 12) return h + 12
  if (!pm && h === 12) return 0
  return h
}

// 날짜 구분선: "--------------- 2026년 12월 9일 수요일 ---------------" 또는 "2026년 12월 9일 수요일"
const DATE_LINE = /^[-─=\s]*(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*[월화수목금토일]요일\s*[-─=\s]*$/
// PC: [닉네임] [오후 3:12] 내용
const PC_LINE = /^\[(.+?)\]\s*\[(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})\]\s?(.*)$/i
// 안드로이드: 2026년 12월 9일 오후 3:12, 닉네임 : 내용
const AND_LINE = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*,\s*(.+?)\s:\s(.*)$/
// 아이폰: 2026. 12. 9. 오후 3:12, 닉네임 : 내용  /  2026. 12. 9. 15:12, 닉네임 : 내용
const IOS_LINE = /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*,\s*(.+?)\s:\s(.*)$/i
// 시스템 줄(보낸 사람 없음): "2026년 12월 9일 오후 3:12, 콩이맘님이 들어왔습니다."
const AND_SYS = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s*(오전|오후)?\s*\d{1,2}:\d{2}(?::\d{2})?\s*(,.*)?$/
const IOS_SYS = /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*(오전|오후|AM|PM)?\s*\d{1,2}:\d{2}(?::\d{2})?\s*(,.*)?$/i
// CSV: 2026-12-09 15:12:00,"닉네임","내용"
const CSV_LINE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*,\s*"((?:[^"]|"")*)"\s*,\s*"((?:[^"]|"")*)"\s*$/
// 이름 : 내용 (시간 없음)
const PLAIN_LINE = /^([^\s:][^:]{0,29}?)\s*:\s(.+)$/

/**
 * @param fallbackDate 날짜가 없는 형식(PC 복사)에서 쓸 날짜 'YYYY-MM-DD' (KST)
 */
export function parseKakaoExport(input: string, fallbackDate: string): ExportResult {
  const lines = input.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').split('\n')
  const messages: ExportMessage[] = []
  let room: string | null = null
  let skipped = 0
  const [fy, fm, fd] = fallbackDate.split('-').map(Number)
  let cur = { y: fy, m: fm, d: fd }
  let last: ExportMessage | null = null
  const formats = new Set<string>()
  // CSV 여러 줄 메시지 처리용
  let csvOpen: ExportMessage | null = null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const t = line.trim()
    if (csvOpen) {
      // 따옴표가 닫힐 때까지 이어 붙이기
      const close = /^(.*?)"\s*$/.exec(line)
      if (close && !/""$/.test(close[1] + '"') ) {
        csvOpen.text += '\n' + close[1].replace(/""/g, '"')
        csvOpen = null
      } else csvOpen.text += '\n' + line.replace(/""/g, '"')
      continue
    }
    if (!t) continue
    if (i < 3) {
      const h = /^(.+?)\s*(?:님과)?\s*카카오톡\s*대화$/.exec(t)
      if (h) {
        room = h[1].trim()
        continue
      }
      if (/^저장한 날짜\s*:/.test(t)) continue
      if (/^Date,User,Message$/i.test(t)) {
        formats.add('csv')
        continue
      }
    }
    let m = DATE_LINE.exec(t)
    if (m) {
      cur = { y: +m[1], m: +m[2], d: +m[3] }
      last = null
      continue
    }
    if ((m = PC_LINE.exec(line))) {
      formats.add('pc')
      const h = to24(m[2], +m[3])
      last = { sender: m[1].trim(), text: m[5], sentAt: kstIso(cur.y, cur.m, cur.d, h, +m[4]), line: i + 1 }
      messages.push(last)
      continue
    }
    if ((m = AND_LINE.exec(line))) {
      formats.add('android')
      cur = { y: +m[1], m: +m[2], d: +m[3] }
      last = { sender: m[7].trim(), text: m[8], sentAt: kstIso(+m[1], +m[2], +m[3], to24(m[4], +m[5]), +m[6]), line: i + 1 }
      messages.push(last)
      continue
    }
    if ((m = IOS_LINE.exec(line))) {
      formats.add('ios')
      cur = { y: +m[1], m: +m[2], d: +m[3] }
      last = { sender: m[7].trim(), text: m[8], sentAt: kstIso(+m[1], +m[2], +m[3], to24(m[4], +m[5]), +m[6]), line: i + 1 }
      messages.push(last)
      continue
    }
    if ((m = CSV_LINE.exec(line)) || (formats.has('csv') && (m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?\s*,\s*"((?:[^"]|"")*)"\s*,\s*"(.*)$/.exec(line)))) {
      formats.add('csv')
      const closed = CSV_LINE.test(line)
      last = { sender: m[7].replace(/""/g, '"').trim(), text: m[8].replace(/""/g, '"'), sentAt: kstIso(+m[1], +m[2], +m[3], +m[4], +m[5], m[6] ? +m[6] : 0), line: i + 1 }
      messages.push(last)
      if (!closed) csvOpen = last
      continue
    }
    if (AND_SYS.test(t) || IOS_SYS.test(t)) {
      // 입장·퇴장 같은 안내 줄
      last = null
      skipped++
      continue
    }
    if (last && last.sentAt === null && (m = PLAIN_LINE.exec(t))) {
      // 시간 없는 '이름 : 내용' 형식이 이어짐
      last = { sender: m[1].trim(), text: m[2], sentAt: null, line: i + 1 }
      messages.push(last)
      continue
    }
    if (last) {
      // 여러 줄 메시지의 다음 줄
      last.text += '\n' + line
      continue
    }
    if ((m = PLAIN_LINE.exec(t))) {
      formats.add('plain')
      last = { sender: m[1].trim(), text: m[2], sentAt: null, line: i + 1 }
      messages.push(last)
      continue
    }
    skipped++
  }
  for (const msg of messages) msg.text = msg.text.replace(/\s+$/, '')
  return { room, messages: messages.filter((x) => x.text.trim() !== ''), skipped, format: [...formats].join('+') || 'unknown' }
}

