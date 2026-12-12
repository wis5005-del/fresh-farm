import {
  errorMessage,
  fail,
  int,
  json,
  parseBody,
  requireAdmin,
  serverSupabase,
  str,
  taxType,
  uploadImage,
  readDetails,
  barcodeValue,
} from '@/lib/admin-api'
import { normalizeList } from '@/lib/kakao/server'

/** GET /api/admin/templates?q=검색어  — 상품 라이브러리 목록 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied
  const q = new URL(request.url).searchParams.get('q')?.trim()

  try {
    const supabase = serverSupabase()
    let query = supabase.from('product_templates').select('*').order('name', { ascending: true })
    if (q) query = query.ilike('name', `%${q.replace(/[%_]/g, (c) => '\\' + c)}%`)
    const { data, error } = await query
    if (error) return fail(500, error.message)
    return json({ templates: data })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}

/**
 * POST /api/admin/templates
 * { name, default_price?, default_stock?, cost_price?, tax_type?('taxable'|'exempt'), description?, image?(base64) | image_url? }
 * 또는 { from_product_id } 로 기존 판매 상품을 그대로 템플릿으로 저장
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied

  try {
    const { fields, file } = await parseBody(request)
    const supabase = serverSupabase()

    const fromId = str(fields.from_product_id)
    let base: Record<string, unknown> | null = null
    if (fromId) {
      const { data, error } = await supabase.from('products').select('*').eq('id', fromId).maybeSingle()
      if (error) return fail(500, error.message)
      if (!data) return fail(404, 'from_product_id not found')
      base = data
    }

    const name = str(fields.name) ?? (base?.name as string | undefined)
    if (!name) return fail(400, 'name is required')
    let imageUrl: string | null =
      fields.image_url === undefined ? ((base?.image_url as string | null) ?? null) : (str(fields.image_url) ?? null)
    const b64 = str(fields.image ?? fields.image_base64)
    if (file || b64) imageUrl = await uploadImage(supabase, { file, base64: b64, mime: str(fields.image_type) }, 'templates')

    const row = {
      name,
      description:
        fields.description === undefined ? ((base?.description as string | null) ?? null) : (str(fields.description) ?? null),
      image_url: imageUrl,
      default_price: int(fields.default_price, 'default_price') ?? (base?.price as number | undefined) ?? null,
      default_stock: int(fields.default_stock, 'default_stock') ?? (base?.stock as number | undefined) ?? null,
      cost_price:
        fields.cost_price === undefined
          ? ((base?.cost_price as number | null | undefined) ?? null)
          : (int(fields.cost_price, 'cost_price') ?? null),
      tax_type: taxType(fields.tax_type) ?? (base?.tax_type as 'taxable' | 'exempt' | undefined) ?? 'taxable',
      aliases: normalizeList(fields.aliases === undefined ? (base?.aliases ?? []) : fields.aliases),
      barcode: fields.barcode === undefined ? ((base?.barcode as string | null | undefined) ?? null) : (barcodeValue(fields.barcode) ?? null),
      ...readDetails(fields, base),
    }
    const { data, error } = await supabase.from('product_templates').insert(row).select('*').single()
    if (error) return fail(500, error.message)
    return json({ template: data }, 201)
  } catch (e) {
    return fail(400, errorMessage(e))
  }
}
