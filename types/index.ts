export type TaxType = 'taxable' | 'exempt'

export type StorageType = 'cold' | 'frozen' | 'room'

/** 상품 상세 정보 (라이브러리에 한 번 입력 → 매일 상품으로 이어짐) */
export interface ProductDetails {
  storage_type?: StorageType | null
  /** 예: 0~5℃에서 보관하세요 */
  storage_note?: string | null
  /** 예: 경북 영주 */
  origin?: string | null
  /** 예: 국산 */
  origin_note?: string | null
  /** 예: 1.5kg */
  weight?: string | null
  /** 예: 5~6입 */
  composition?: string | null
  /** 소비기한: 판매일로부터 N일 */
  shelf_life_days?: number | null
  /** 예: 수령 후 7일 이내 */
  expiry_note?: string | null
}

export interface Product extends ProductDetails {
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
  /** "오늘만" 배지 */
  today_only?: boolean
  /** 공개 후기 수 (public_products에서만) */
  review_count?: number
  /** 상품 바코드 (키오스크 스캔). null = 없음 */
  barcode?: string | null
  /** 손님 화면 카테고리 (과일·채소·반찬·밀키트·기타) */
  category?: string | null
  /** 할인 표시용 정가(원). null = 할인 표시 없음 */
  original_price?: number | null
  /** 단가 기준 g (100g당 가격). null = 숨김 */
  unit_grams?: number | null
  /** 인분 수 (1인분 가격). null = 숨김 */
  servings?: number | null
  created_at: string
}

/** 오픈 예정 상품 (public_upcoming_products) */
export interface UpcomingProduct {
  id: string
  name: string
  price: number
  image_url: string | null
  sale_date: string
  opens_at: string
  storage_type: StorageType | null
  today_only: boolean
  review_count: number
}

export interface Review {
  id: string
  image_url: string | null
  body: string
  author_name: string
  source: string
  product_name: string | null
  product_id?: string | null
  is_visible?: boolean
  sort_order?: number | null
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
  /** 결제 상태: unpaid(미결제) | paid(결제완료) | refunded(환불) */
  payment_status?: PaymentStatus
  /** 결제 수단: card | cash | transfer | other */
  payment_method?: PaymentMethod | null
  paid_at?: string | null
  /** 픽업 시간대 (매장 설정이 생기면 사용) */
  pickup_slot?: string | null
  created_at: string
}

export type PaymentStatus = 'unpaid' | 'paid' | 'refunded'
export type PaymentMethod = 'card' | 'cash' | 'transfer' | 'other'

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
export interface ProductTemplate extends ProductDetails {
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
  /** 상품 바코드 (라이브러리에서 올릴 때 판매 상품으로 복사) */
  barcode?: string | null
  sort_order: number | null
  created_at: string
  updated_at: string
}
