import {
  bool,
  date,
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
  writeMode,
} from '@/lib/admin-api'
import { isISODate, parsePublishAt, todayKST } from '@/lib/kst'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * GET /api/admin/products?date=YYYY-MM-DD
 * 해당 판매일(기본: 오늘 KST)의 상품과 전체 상품 라이브러리(템플릿)를 돌려줍니다.
 */
export async function GET(request: Request) {
  const denied = requireAdmin(request)
  if (denied) return denied

  const url = new URL(request.url)
  const d = url.searchParams.get('date') || todayKST()
  if (!isISODate(d)) return fail(400, 'date must be YYYY-MM-DD')

  try {
    const supabase = serverSupabase()
    const [products, templates] = await Promise.all([
      supabase
        .from('products')
        .select('*')
        .eq('sale_date', d)
        .order('sort_order', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true }),
      supabase.from('product_templates').select('*').order('name', { ascending: true }),
    ])
    if (products.error) return fail(500, products.error.message)
    return json({
      date: d,
      products: products.data,
      templates: templates.error ? [] : templates.data,
      ...(templates.error ? { templates_error: templates.error.message } : {}),
      write_mode: writeMode(),
    })
  } catch (e) {
    return fail(500, errorMessage(e))
  }
}

type Created = { product: Record<string, unknown>; template?: Record<string, unknown> }

async function createOne(
  supabase: SupabaseClient,
  fields: Record<string, unknown>,
  file: File | null
): Promise<Created> {
  const templateId = str(fields.template_id)
  let template: Record<string, unknown> | null = null
  if (templateId) {
    const { data, error } = await supabase.from('product_templates').select('*').eq('id', templateId).maybeSingle()
    if (error) throw new Error(`template lookup failed: ${error.message}`)
    if (!data) throw new Error('template_id not found')
    template = data
  }

  const name = str(fields.name) ?? (template?.name as string | undefined)
  const price = int(fields.price, 'price') ?? (template?.default_price as number | null | undefined) ?? undefined
  const stock = int(fields.stock, 'stock') ?? (template?.default_stock as number | null | undefined) ?? undefined
  if (!name) throw new Error('name is required (or pass template_id)')
  if (price === undefined) throw new Error('price is required')
  if (stock === undefined) throw new Error('stock is required')

  const description =
    fields.description === undefined ? ((template?.description as string | null) ?? null) : (str(fields.description) ?? null)

  let imageUrl: string | null =
    fields.image_url === undefined ? ((template?.image_url as string | null) ?? null) : (str(fields.image_url) ?? null)
  const b64 = str(fields.image ?? fields.image_base64)
  if (file || b64) {
    imageUrl = await uploadImage(supabase, { file, base64: b64, mime: str(fields.image_type) }, 'products')
  }

  // 매입가(원, 없으면 null)와 과세 구분(기본 과세). 템플릿에서 가져올 수도 있어요.
  const costPrice =
    fields.cost_price === undefined
      ? ((template?.cost_price as number | null | undefined) ?? null)
      : (int(fields.cost_price, 'cost_price') ?? null)
  const tax = taxType(fields.tax_type) ?? (template?.tax_type as 'taxable' | 'exempt' | undefined) ?? 'taxable'

  const saleDate = date(fields.sale_date) ?? todayKST()
  const row: Record<string, unknown> = {
    name,
    description,
    price,
    stock,
    image_url: imageUrl,
    cost_price: costPrice,
    tax_type: tax,
    sale_date: saleDate,
    is_active: bool(fields.is_active) ?? true,
    // 생략/null/"now" = 즉시 공개, "HH:MM" = sale_date의 그 시각(KST), ISO = 그 시각
    publish_at: parsePublishAt(fields.publish_at, saleDate),
  }
  const sortOrder = int(fields.sort_order, 'sort_order')
  if (sortOrder !== undefined) row.sort_order = sortOrder

  const { data: product, error } = await supabase.from('products').insert(row).select('*').single()
  if (error) throw new Error(`product insert failed: ${error.message}`)

  const result: Created = { product }
  if (bool(fields.save_as_template)) {
    const { data: tpl, error: tErr } = await supabase
      .from('product_templates')
      .insert({ name, description, image_url: imageUrl, default_price: price, default_stock: stock, cost_price: costPrice, tax_type: tax })
      .select('*')
      .single()
    if (tErr) throw new Error(`product created (id ${product.id}) but template save failed: ${tErr.message}`)
    result.template = tpl
  }
  return result
}

/**
 * POST /api/admin/products
 * 단건: { name, price, stock, cost_price?(원, 1개당 매입가), tax_type?('taxable'=과세(기본) | 'exempt'=면세), sale_date?, publish_at?(ISO | "HH:MM" KST | null=바로 공개), description?, image?(base64), image_url?, template_id?, save_as_template? }
 * 여러 건: { items: [ ...위와 같은 객체 ] }  (각 항목은 따로 처리되어 결과가 항목별로 돌아옵니다)
 * multipart/form-data도 됩니다(파일 필드 이름: image).
 */
export async function POST(request: Request) {
  const denied = requireAdmin(request)
  if (denied) return denied

  let body
  try {
    body = await parseBody(request)
  } catch (e) {
    return fail(400, `invalid body: ${errorMessage(e)}`)
  }

  let supabase: SupabaseClient
  try {
    supabase = serverSupabase()
  } catch (e) {
    return fail(500, errorMessage(e))
  }

  const items = body.fields.items
  if (Array.isArray(items)) {
    if (items.length === 0) return fail(400, 'items is empty')
    if (items.length > 50) return fail(400, 'at most 50 items per request')
    const results = []
    for (const item of items) {
      if (!item || typeof item !== 'object') {
        results.push({ ok: false, error: 'item must be an object' })
        continue
      }
      try {
        results.push({ ok: true, ...(await createOne(supabase, item as Record<string, unknown>, null)) })
      } catch (e) {
        results.push({ ok: false, error: errorMessage(e) })
      }
    }
    const created = results.filter((r) => r.ok).length
    return json({ created, failed: results.length - created, results }, created > 0 ? 201 : 400)
  }

  try {
    const result = await createOne(supabase, body.fields, body.file)
    return json(result, 201)
  } catch (e) {
    const msg = errorMessage(e)
    return fail(/insert failed|upload failed|lookup failed|template save failed/.test(msg) ? 500 : 400, msg)
  }
}
