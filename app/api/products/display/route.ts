import { serverSupabase, serviceKeyProblem } from '@/lib/admin-api'

// 손님 화면 표시용 추가 정보 (카테고리·정가·단가 기준).
// products 테이블은 RLS로 잠겨 있어서, 서버에서 읽되 공개 함수(public_products_by_ids)가
// 보여 주는 상품(공개·판매 중)만 돌려줘요. 가격·재고·주문 규칙과는 관계없어요.
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(request: Request) {
  const url = new URL(request.url)
  const ids = (url.searchParams.get('ids') || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => UUID.test(s))
    .slice(0, 200)
  const headers = { 'Cache-Control': 'no-store' }
  if (ids.length === 0) return Response.json({ items: [] }, { headers })
  if (serviceKeyProblem(process.env.SUPABASE_SERVICE_ROLE_KEY)) return Response.json({ items: [] }, { headers })
  try {
    const supabase = serverSupabase()
    const { data: visible, error: vErr } = await supabase.rpc('public_products_by_ids', { p_ids: ids })
    if (vErr || !Array.isArray(visible) || visible.length === 0) return Response.json({ items: [] }, { headers })
    const shown = (visible as { id: string }[]).map((v) => v.id)
    const { data, error } = await supabase
      .from('products')
      .select('id, category, original_price, unit_grams, servings')
      .in('id', shown)
    // 새 컬럼이 아직 없는 DB여도 화면은 그대로 (할인·단가만 숨김)
    if (error || !Array.isArray(data)) return Response.json({ items: [] }, { headers })
    return Response.json({ items: data }, { headers })
  } catch {
    return Response.json({ items: [] }, { headers })
  }
}
