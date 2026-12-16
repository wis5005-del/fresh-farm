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
  readDetails,
  barcodeValue,
  barcodeConflict,
  readDisplayFields,
  checkOriginalPrice
} from '@/lib/admin-api'
import { isISODate, parsePublishAt, todayKST } from '@/lib/kst'
import type { SupabaseClient } from '@supabase/supabase-js'
import { normalizeList } from '@/lib/kakao/server'

/**
 * GET /api/admin/products?date=YYYY-MM-DD | ?all=1 | ?before=YYYY-MM-DD (&templates=0)
 * 해당 판매일(기본: 오늘 KST)의 상품과 전체 상품 라이브러리(템플릿)를 돌려줍니다.
 */
export async function GET(request: Request) {
  const denied = await requireAdmin(request)
  if (denied) return denied

  const url = new URL(request.url)
  const all = url.searchParams.get('all') === '1'
  const before = url.searchParams.get('before')
  const withTemplates = url.searchParams.get('templates') !== '0'
  let d = url.searchParams.get('date') || todayKST()
  if (!isISODate(d)) return fail(400, 'date must be YYYY-MM-DD')

  try {
    const supabase = serverSupabase()
    // ?before=YYYY-MM-DD : 그 날짜 이전에 상품이 있었던 가장 최근 날짜의 상품 (어제 상품 불러오기)
    if (before) {
      if (!isISODate(before)) return fail(400, 'before must be YYYY-MM-DD')
      const { data: last, error: lErr } = await supabase
        .from('products')
        .select('sale_date')
        .lt('sale_date', before)
        .order('sale_date', { ascending: false })
        .limit(1)
      if (lErr) return fail(500, lErr.message)
      if (!last || last.length === 0 || !last[0].sale_date) return json({ date: null, products: [] })
      d = last[0].sale_date as string
    }
    let pq = supabase.from('products').select('*')
    if (!all) pq = pq.eq('sale_date', d)
    const [products, templates] = await Promise.all([
      pq
        .order('sale_date', { ascending: false })
        .order('sort_order', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true }),
      withTemplates
        ? supabase.from('product_templates').select('*').order('name', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ])
    if (products.error) return fail(500, products.error.message)
    return json({
      date: all ? null : d,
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

type Prepared = {
  row: Record<string, unknown>
  tpl: Record<string, unknown> | null
}

async function prepareOne(supabase: SupabaseClient, fields: Record<string, unknown>, file: File | null): Promise<Prepared> {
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

  // 카톡 주문 별칭: 보내면 그 값, 아니면 라이브러리 상품의 별칭
  const aliases = fields.aliases === undefined ? normalizeList(template?.aliases ?? []) : normalizeList(fields.aliases)

  const saleDate = date(fields.sale_date) ?? todayKST()
  // 바코드: 보내면 그 값(빈 값 = 없음), 아니면 라이브러리 상품의 바코드
  const code = fields.barcode === undefined ? ((template?.barcode as string | null | undefined) ?? null) : barcodeValue(fields.barcode)
  const row: Record<string, unknown> = {
    barcode: code ?? null,
    name,
    description,
    price,
    stock,
    image_url: imageUrl,
    cost_price: costPrice,
    tax_type: tax,
    aliases,
    sale_date: saleDate,
    is_active: bool(fields.is_active) ?? true,
    // 생략/null/"now" = 즉시 공개, "HH:MM" = sale_date의 그 시각(KST), ISO = 그 시각
    publish_at: parsePublishAt(fields.publish_at, saleDate),
    today_only: bool(fields.today_only) ?? false,
    ...readDetails(fields, template),
    ...readDisplayFields(fields),
  }
  checkOriginalPrice(row.original_price, row.price)
  const sortOrder = int(fields.sort_order, 'sort_order')
  if (sortOrder !== undefined) row.sort_order = sortOrder

  const tpl = bool(fields.save_as_template)
    ? {
        name,
        description,
        image_url: imageUrl,
        default_price: price,
        default_stock: stock,
        cost_price: costPrice,
        tax_type: tax,
        aliases,
        barcode: code ?? null,
        ...readDetails(fields, template),
      }
    : null
  return { row, tpl }
}

async function createOne(supabase: SupabaseClient, fields: Record<string, unknown>, file: File | null): Promise<Created> {
  const { row, tpl: tplRow } = await prepareOne(supabase, fields, file)
  const dup = await barcodeConflict(supabase, row.barcode as string | null, row.sale_date as string)
  if (dup) throw new Error(`barcode_conflict: ${dup}`)
  const { data: product, error } = await supabase.from('products').insert(row).select('*').single()
  if (error) throw new Error(`product insert failed: ${error.message}`)

  const result: Created = { product }
  if (tplRow) {
    const { data: tpl, error: tErr } = await supabase.from('product_templates').insert(tplRow).select('*').single()
    if (tErr) throw new Error(`product created (id ${product.id}) but template save failed: ${tErr.message}`)
    result.template = tpl
  }
  return result
}

/**
 * POST /api/admin/products
 * 단건: { name, price, stock, barcode?(빈 값 = 없음, 같은 판매일에 중복이면 409), cost_price?(원, 1개당 매입가), tax_type?('taxable'=과세(기본) | 'exempt'=면세), sale_date?, publish_at?(ISO | "HH:MM" KST | null=바로 공개), description?, image?(base64), image_url?, template_id?, save_as_template? }
 * 여러 건: { items: [ ...위와 같은 객체 ], atomic? }  (기본은 항목별 처리·결과, atomic: true면 전부 성공하거나 전부 실패)
 * multipart/form-data도 됩니다(파일 필드 이름: image).
 */
export async function POST(request: Request) {
  const denied = await requireAdmin(request)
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
    // atomic: true → 전부 검사한 뒤 한 번에 넣습니다(하나라도 틀리면 아무것도 안 들어감). 관리자 화면이 사용.
    if (bool(body.fields.atomic)) {
      const rows: Record<string, unknown>[] = []
      try {
        for (const item of items) {
          if (!item || typeof item !== 'object') throw new Error('item must be an object')
          const { row, tpl } = await prepareOne(supabase, item as Record<string, unknown>, null)
          if (tpl) throw new Error('save_as_template is not supported with atomic')
          const code = row.barcode as string | null
          const dup =
            (code && rows.find((x) => x.barcode === code && x.sale_date === row.sale_date)?.name) ||
            (await barcodeConflict(supabase, code, row.sale_date as string))
          if (dup) throw new Error(`barcode_conflict: ${dup}`)
          rows.push(row)
        }
      } catch (e) {
        const msg = errorMessage(e)
        return fail(msg.startsWith('barcode_conflict') ? 409 : 400, msg)
      }
      const { data, error } = await supabase.from('products').insert(rows).select('*')
      if (error) return fail(500, `product insert failed: ${error.message}`)
      return json({ created: data?.length ?? 0, failed: 0, products: data }, 201)
    }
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
    if (msg.startsWith('barcode_conflict')) return fail(409, msg)
    return fail(/insert failed|upload failed|lookup failed|template save failed|check failed/.test(msg) ? 500 : 400, msg)
  }
}
