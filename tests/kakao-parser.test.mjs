// 카톡 주문 해석기 단위 테스트:  node --test tests/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseMessage, codeFromNickname, customerKey, nicknameBase } from '../lib/kakao/parse.ts'
import { parseKakaoExport } from '../lib/kakao/export.ts'

const P = [
  { id: 'carrot', name: '제주 햇당근 1kg', aliases: ['당근'], state: 'ok' },
  { id: 'straw', name: '설향 딸기 500g', aliases: ['딸기'], state: 'ok' },
  { id: 'egg', name: '무항생제 계란 30구', aliases: ['계란', '달걀'], state: 'ok' },
  { id: 'apple', name: '부사 사과 3kg', aliases: [], state: 'ok' },
  { id: 'pear', name: '신고 배', aliases: ['배'], state: 'ok' },
  { id: 'tomato', name: '대저 토마토', aliases: ['짭짤이'], state: 'sold_out' },
  { id: 'kimchi', name: '포기김치 2kg', aliases: ['김치'], state: 'not_published' },
  { id: 'onion', name: '양파 3kg', aliases: [], state: 'ok' },
  { id: 'onion2', name: '햇양파 1kg', aliases: [], state: 'ok' },
  { id: 'grape1', name: '샤인머스캣 1kg', aliases: [], state: 'ok' },
  { id: 'grape2', name: '샤인머스캣 2kg', aliases: [], state: 'ok' },
]
const opts = { products: P, managers: ['프레시팜 매니저', '사장님'] }
const parse = (t, s = '콩이맘3857') => parseMessage(t, s, opts)
const lines = (r) => (r.lines || []).map((l) => l.product_id + ':' + l.op + ':' + l.qty).join(' ')

const ORDERS = [
  // [메시지, 닉네임, 기대 lines, 기대 번호]
  ['당근1', '콩이맘3857', 'carrot:add:1', '3857'],
  ['당근 2', '콩이맘3857', 'carrot:add:2', '3857'],
  ['당근2개', '콩이맘3857', 'carrot:add:2', '3857'],
  ['당근 2개요', '콩이맘3857', 'carrot:add:2', '3857'],
  ['딸기 2 3857', '콩이맘', 'straw:add:2', '3857'],
  ['3857 딸기2', '콩이맘', 'straw:add:2', '3857'],
  ['딸기2 #3857', '콩이맘', 'straw:add:2', '3857'],
  ['당근1 딸기2', '콩이맘3857', 'carrot:add:1 straw:add:2', '3857'],
  ['당근1, 딸기2 부탁드려요', '콩이맘3857', 'carrot:add:1 straw:add:2', '3857'],
  ['당근 1\n딸기 2\n계란 1', '콩이맘3857', 'carrot:add:1 straw:add:2 egg:add:1', '3857'],
  ['당근 딸기 각 1개씩', '콩이맘3857', 'carrot:add:1 straw:add:1', '3857'],
  ['당근, 딸기 2개씩 주세요', '콩이맘3857', 'carrot:add:2 straw:add:2', '3857'],
  ['당근 1개 추가', '콩이맘3857', 'carrot:add:1', '3857'],
  ['당근 하나 더요', '콩이맘3857', 'carrot:add:1', '3857'],
  ['당근 한개 주세요', '콩이맘3857', 'carrot:add:1', '3857'],
  ['딸기 두팩이요', '콩이맘3857', 'straw:add:2', '3857'],
  ['계란 한판', '콩이맘3857', 'egg:add:1', '3857'],
  ['달걀x2', '콩이맘3857', 'egg:add:2', '3857'],
  ['당근 취소', '콩이맘3857', 'carrot:remove:0', '3857'],
  ['당근 1개 취소요', '콩이맘3857', 'carrot:sub:1', '3857'],
  ['딸기 1개 빼주세요', '콩이맘3857', 'straw:sub:1', '3857'],
  ['당근1 딸기1 취소할게요', '콩이맘3857', 'carrot:sub:1 straw:sub:1', '3857'],
  ['당근 3개로 변경해주세요', '콩이맘3857', 'carrot:set:3', '3857'],
  ['배2', '콩이맘3857', 'pear:add:2', '3857'],
  ['배 한개요', '콩이맘3857', 'pear:add:1', '3857'],
  ['사과 1', '콩이맘3857', 'apple:add:1', '3857'],
  ['부사 사과 3kg 1개', '콩이맘3857', 'apple:add:1', '3857'],
  ['제주 햇당근 1kg 2개', '콩이맘3857', 'carrot:add:2', '3857'],
  ['햇양파 1kg 1', '콩이맘3857', 'onion2:add:1', '3857'],
  ['양파 3kg 1개', '콩이맘3857', 'onion:add:1', '3857'],
  ['양파 1', '콩이맘3857', 'onion:add:1', '3857'],
  ['당근 딸기 취소', '콩이맘3857', 'carrot:remove:0 straw:remove:0', '3857'],
  ['당근이랑 딸기 하나씩이요', '콩이맘3857', 'carrot:add:1 straw:add:1', '3857'],
  ['짭짤이 2개 취소', '콩이맘3857', 'tomato:sub:2', '3857'],
  ['당근1 010-1234-3857', '콩이맘', 'carrot:add:1', '3857'],
  ['당근2', '(3857)콩이맘', 'carrot:add:2', '3857'],
  ['당근2', '콩이맘 3857', 'carrot:add:2', '3857'],
  ['당근 2', '콩이맘', 'carrot:add:2', null],
]
for (const [msg, sender, want, code] of ORDERS) {
  test('주문: ' + JSON.stringify(msg) + ' / ' + sender, () => {
    const r = parse(msg, sender)
    assert.equal(r.kind, 'order', JSON.stringify(r))
    assert.equal(lines(r), want)
    assert.equal(r.code, code)
  })
}

test('전체 취소', () => {
  for (const t of ['취소', '주문 취소할게요', '전체 취소요', '취소해주세요']) {
    const r = parse(t)
    assert.equal(r.kind, 'order', t + ' ' + JSON.stringify(r))
    assert.equal(r.cancelAll, true)
  }
})

const REVIEWS = [
  ['사과2 망고1', 'unknown_product'],
  ['망고 2개', 'unknown_product'],
  ['포도 하나', 'unknown_product'],
  ['당근 주세요', 'no_quantity'],
  ['딸기요', 'no_quantity'],
  ['1개 추가요', 'no_product'],
  ['샤인머스캣 1', 'ambiguous_product'],
  ['토마토 2', 'sold_out'],
  ['짭짤이 1', 'sold_out'],
  ['김치 1', 'not_published'],
  ['당근 2개 남았나요?', 'question'],
  ['딸기 1개 가능할까요', 'question'],
  ['당근1 1234 5678', 'code_conflict'],
  ['당근 1 1111', 'code_conflict'],
  ['당근 50', 'quantity_large'],
  ['당근 0개', 'quantity_unclear'],
  ['당근 100', 'quantity_unclear'],
  ['당근1 딸기 취소', 'mixed_ops'],
  ['취소 되나요?', 'question'],
]
for (const [msg, code] of REVIEWS) {
  test('검수: ' + JSON.stringify(msg), () => {
    const r = parse(msg, msg === '당근 1 1111' ? '콩이맘3857' : '콩이맘3857')
    assert.equal(r.kind, 'review', JSON.stringify(r))
    assert.equal(r.code_, code, JSON.stringify(r))
    assert.ok(r.reason.length > 0)
  })
}

const IGNORES = [
  ['감사합니다~', '콩이맘'],
  ['오늘 픽업 몇시까지에요?', '콩이맘'],
  ['사진', '콩이맘'],
  ['이모티콘', '콩이맘'],
  ['삭제된 메시지입니다.', '콩이맘'],
  ['당근 50개 들어왔어요!', '사장님'],
  ['오늘 딸기 2팩 남았습니다', '프레시팜 매니저'],
  ['네 좋아요', '콩이맘'],
  ['https://example.com/abc', '콩이맘'],
  ['', '콩이맘'],
]
for (const [msg, sender] of IGNORES) {
  test('무시: ' + JSON.stringify(msg) + ' / ' + sender, () => {
    const r = parse(msg, sender)
    assert.equal(r.kind, 'ignore', JSON.stringify(r))
  })
}

test('3000원 같은 가격, 시간은 번호로 보지 않음', () => {
  const r = parse('당근1 3000원 맞죠', '콩이맘')
  assert.notEqual(r.code, '3000')
  const r2 = parse('당근1 12:30 픽업', '콩이맘')
  assert.equal(r2.kind, 'order')
  assert.equal(r2.code, null)
})

test('한 글자 별칭은 다른 낱말 속에서는 안 맞음', () => {
  const r = parse('배달 되나요', '콩이맘')
  assert.notEqual(r.kind, 'order')
  assert.ok(!(r.lines || []).some((l) => l.product_id === 'pear'))
})

test('닉네임 번호·손님 키', () => {
  assert.equal(codeFromNickname('콩이맘3857'), '3857')
  assert.equal(codeFromNickname('콩이맘(3857)'), '3857')
  assert.equal(codeFromNickname('3857 콩이맘'), '3857')
  assert.equal(codeFromNickname('콩이맘'), null)
  assert.equal(codeFromNickname('콩이맘12345'), null)
  assert.equal(nicknameBase('콩이맘 3857'), '콩이맘')
  assert.equal(customerKey('3857', '콩이맘3857'), customerKey('3857', '콩이맘'))
})

test('내보내기: PC', () => {
  const txt = '프레시팜 공동구매 님과 카카오톡 대화\n저장한 날짜 : 2026-12-09 15:41:00\n\n--------------- 2026년 12월 9일 수요일 ---------------\n[콩이맘3857] [오후 3:12] 당근1\n[딸기러버] [오후 3:13] 딸기 2\n계란 1\n[프레시팜 매니저] [오전 9:00] 오늘 상품 안내'
  const r = parseKakaoExport(txt, '2026-12-01')
  assert.equal(r.room, '프레시팜 공동구매')
  assert.equal(r.messages.length, 3)
  assert.equal(r.messages[0].sender, '콩이맘3857')
  assert.equal(r.messages[0].sentAt, '2026-12-09T06:12:00.000Z')
  assert.equal(r.messages[1].text, '딸기 2\n계란 1')
  assert.equal(r.messages[2].sentAt, '2026-12-09T00:00:00.000Z')
})
test('내보내기: 안드로이드', () => {
  const txt = '프레시팜 공동구매 님과 카카오톡 대화\n저장한 날짜 : 2026년 12월 9일 오후 3:40\n\n2026년 12월 9일 수요일\n2026년 12월 9일 오후 3:12, 콩이맘3857 : 당근1\n2026년 12월 9일 오후 3:12, 콩이맘님이 들어왔습니다.\n2026년 12월 9일 오전 11:05, 딸기 러버 : 딸기 2 1234\n2026년 12월 9일 오후 12:01, 새벽 : 시간: 괜찮아요'
  const r = parseKakaoExport(txt, '2026-12-01')
  assert.equal(r.messages.length, 3)
  assert.equal(r.messages[1].sender, '딸기 러버')
  assert.equal(r.messages[1].sentAt, '2026-12-09T02:05:00.000Z')
  assert.equal(r.messages[2].sentAt, '2026-12-09T03:01:00.000Z')
  assert.equal(r.messages[2].text, '시간: 괜찮아요')
  assert.equal(r.skipped, 1)
})
test('내보내기: 아이폰', () => {
  const txt = '2026. 12. 9. 오후 3:12, 콩이맘3857 : 당근1\n2026. 12. 9. 15:20, 딸기러버 : 딸기 2'
  const r = parseKakaoExport(txt, '2026-12-01')
  assert.equal(r.messages.length, 2)
  assert.equal(r.messages[0].sentAt, '2026-12-09T06:12:00.000Z')
  assert.equal(r.messages[1].sentAt, '2026-12-09T06:20:00.000Z')
})
test('내보내기: CSV', () => {
  const txt = 'Date,User,Message\n2026-12-09 15:12:00,"콩이맘3857","당근1"\n2026-12-09 15:13:00,"딸기러버","딸기 2\n계란 1"'
  const r = parseKakaoExport(txt, '2026-12-01')
  assert.equal(r.messages.length, 2)
  assert.equal(r.messages[1].text, '딸기 2\n계란 1')
})
test('내보내기: 시간 없는 복사(이름 : 내용)', () => {
  const r = parseKakaoExport('콩이맘3857 : 당근1\n딸기러버: 딸기 2', '2026-12-01')
  assert.equal(r.messages.length, 2)
  assert.equal(r.messages[0].sentAt, null)
})
test('내보내기: PC 복사(날짜 줄 없음) → 기본 날짜', () => {
  const r = parseKakaoExport('[콩이맘3857] [오후 3:12] 당근1', '2026-12-10')
  assert.equal(r.messages[0].sentAt, '2026-12-10T06:12:00.000Z')
})
