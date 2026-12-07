export type Product = {
  id: string
  name: string
  description: string | null
  price: number
  image_url: string | null
  stock: number
  is_active: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

export type Order = {
  id: string
  order_number: string | null
  customer_name: string
  customer_phone: string
  pickup_time: string | null
  status: 'pending' | 'preparing' | 'ready' | 'completed' | 'cancelled'
  total_amount: number
  memo: string | null
  created_at: string
  updated_at: string
}

export type OrderItem = {
  id: string
  order_id: string
  product_id: string | null
  product_name: string
  quantity: number
  price: number
  created_at: string
}