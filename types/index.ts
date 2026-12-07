export interface Product {
  id: string
  name: string
  description: string | null
  price: number
  stock: number
  image_url: string | null
  is_active: boolean
  sale_date: string | null
  sort_order: number | null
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
  created_at: string
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string
  product_name: string
  quantity: number
  price: number
}