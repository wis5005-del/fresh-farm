export type TaxType = 'taxable' | 'exempt'

export interface Product {
  id: string
  name: string
  description: string | null
  price: number
  stock: number
  image_url: string | null
  is_active: boolean
  sale_date: string | null
  publish_at: string | null
  sort_order: number | null
  /** 상품 1개당 매입가(원). null = 미입력 */
  cost_price?: number | null
  /** 과세(기본) | 면세 */
  tax_type?: TaxType
  /** 카톡 주문 별칭 */
  aliases?: string[] | null
  created_at: string
}

export interface Order {
  id: string
  customer_name: string
  customer_phone: string
  pickup_time: string | null
  memo: string | null
  total_amount: number
  status: string
  order_number: string | null
  channel?: string | null
  /** 카톡 주문 픽업 번호(4자리) */
  pickup_code?: string | null
  sale_date?: string | null
  created_at: string
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string
  product_name: string
  quantity: number
  price: number
  /** 주문 시점 매입가 스냅샷. null = 당시 미입력 */
  cost_price?: number | null
  tax_type?: TaxType
}
export interface ProductTemplate {
  id: string
  name: string
  description: string | null
  image_url: string | null
  default_price: number | null
  default_stock: number | null
  cost_price?: number | null
  tax_type?: TaxType
  /** 카톡 주문 별칭 */
  aliases?: string[] | null
  sort_order: number | null
  created_at: string
  updated_at: string
}
