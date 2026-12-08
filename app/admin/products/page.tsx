'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { Product } from '@/types'
import { todayKST, publishLabel, isScheduledFuture } from '@/lib/kst'
import { PublishControl, PUBLISH_NOW, publishFromISO, publishToISO, publishInvalid, type PublishValue } from '@/components/PublishControl'

const ADMIN_PASSWORD = '1234'

export default function ProductsAdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [password, setPassword] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [filterDate, setFilterDate] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [publish, setPublish] = useState<PublishValue>(PUBLISH_NOW)
  const [form, setForm] = useState({
    name: '',
    description: '',
    price: '',
    stock: '',
    image_url: '',
    sale_date: '',
  })

  useEffect(() => {
    const saved = localStorage.getItem('admin_auth')
    if (saved === 'true') {
      setIsAuthenticated(true)
    }

    const today = todayKST()
    setForm((prev) => ({ ...prev, sale_date: today }))
    setFilterDate(today)

    loadProducts(today)
  }, [])

  async function loadProducts(date?: string) {
    const supabase = createClient()
    let query = supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: false })

    if (date) {
      query = query.eq('sale_date', date)
    }

    const { data } = await query
    if (data) setProducts(data as Product[])
    setLoading(false)
  }

  function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    if (password === ADMIN_PASSWORD) {
      localStorage.setItem('admin_auth', 'true')
      setIsAuthenticated(true)
    } else {
      alert('비밀번호가 틀렸습니다.')
    }
  }

  function handleLogout() {
    localStorage.removeItem('admin_auth')
    setIsAuthenticated(false)
  }

  function startEdit(product: Product) {
    setEditingId(product.id)
    setForm({
      name: product.name,
      description: product.description || '',
      price: String(product.price),
      stock: String(product.stock),
      image_url: product.image_url || '',
      sale_date: product.sale_date || '',
    })
    setPublish(publishFromISO(product.publish_at))
    setShowForm(true)
  }

  function cancelEdit() {
    setEditingId(null)
    const today = todayKST()
    setForm({
      name: '',
      description: '',
      price: '',
      stock: '',
      image_url: '',
      sale_date: today,
    })
    setPublish(PUBLISH_NOW)
    setShowForm(false)
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)
    const supabase = createClient()
    const fileName = `${Date.now()}-${file.name}`

    const { error } = await supabase.storage
      .from('product-images')
      .upload(fileName, file)

    if (error) {
      alert('이미지 업로드 실패')
      setUploading(false)
      return
    }

    const { data: urlData } = supabase.storage
      .from('product-images')
      .getPublicUrl(fileName)

    setForm((prev) => ({ ...prev, image_url: urlData.publicUrl }))
    setUploading(false)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const publishAt = publishToISO(publish)
    if (publishAt === undefined) {
      alert('공개할 날짜와 시간을 입력해 주세요.')
      return
    }
    const supabase = createClient()

    const productData = {
      publish_at: publishAt,
      name: form.name,
      description: form.description || null,
      price: Number(form.price),
      stock: Number(form.stock),
      image_url: form.image_url || null,
      sale_date: form.sale_date,
    }

    if (editingId) {
      await supabase.from('products').update(productData).eq('id', editingId)
    } else {
      await supabase.from('products').insert({
        ...productData,
        is_active: true,
      })
    }

    cancelEdit()
    loadProducts(filterDate)
  }

  async function toggleActive(id: string, current: boolean) {
    const supabase = createClient()
    await supabase
      .from('products')
      .update({ is_active: !current })
      .eq('id', id)
    loadProducts(filterDate)
  }

  async function updateStock(id: string, newStock: number) {
    const supabase = createClient()
    await supabase
      .from('products')
      .update({ stock: newStock })
      .eq('id', id)
    loadProducts(filterDate)
  }

  async function saveAsTemplate(product: Product) {
    const supabase = createClient()
    const { error } = await supabase.from('product_templates').insert({
      name: product.name,
      description: product.description,
      image_url: product.image_url,
      default_price: product.price,
      default_stock: product.stock,
    })
    alert(error ? '템플릿 저장 실패 (product_templates 테이블을 먼저 만들어 주세요)' : '상품 라이브러리에 저장했습니다.')
  }

  async function deleteProduct(id: string) {
    if (!confirm('정말 삭제할까요?')) return
    const supabase = createClient()
    await supabase.from('products').delete().eq('id', id)
    loadProducts(filterDate)
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-50 p-6">
        <p>로딩 중...</p>
      </main>
    )
  }

  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="bg-white p-8 rounded-xl border w-full max-w-sm">
          <h1 className="text-xl font-bold mb-4">관리자 로그인</h1>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="비밀번호"
            className="w-full border rounded-lg px-3 py-2 mb-4"
            required
          />
          <button
            type="submit"
            className="w-full bg-black text-white py-2 rounded-lg"
          >
            로그인
          </button>
        </form>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-3xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold">상품 관리</h1>
          <div className="flex gap-4">
            <a href="/admin/library" className="text-sm text-blue-600 underline">
              상품 라이브러리
            </a>
            <a href="/admin" className="text-sm text-blue-600 underline">
              주문 관리
            </a>
            <button onClick={handleLogout} className="text-sm text-red-600 underline">
              로그아웃
            </button>
            <button
              onClick={() => {
                if (showForm && editingId) cancelEdit()
                else setShowForm(!showForm)
              }}
              className="bg-black text-white px-4 py-2 rounded-lg text-sm"
            >
              {showForm ? '닫기' : '상품 추가'}
            </button>
          </div>
        </div>

        <div className="mb-6 flex items-center gap-3">
          <label className="text-sm font-medium">날짜 보기:</label>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => {
              setFilterDate(e.target.value)
              loadProducts(e.target.value)
            }}
            className="border rounded-lg px-3 py-2 text-sm"
          />
          <button
            onClick={() => {
              setFilterDate('')
              loadProducts()
            }}
            className="text-sm text-blue-600 underline"
          >
            전체 보기
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleSubmit} className="bg-white p-5 rounded-xl border mb-6 space-y-3">
            <div className="flex justify-between items-center">
              <h2 className="font-medium">{editingId ? '상품 수정' : '상품 추가'}</h2>
              {editingId && (
                <button type="button" onClick={cancelEdit} className="text-sm text-gray-500 underline">
                  취소
                </button>
              )}
            </div>

            <input
              placeholder="상품명"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full border rounded-lg px-3 py-2"
              required
            />
            <input
              placeholder="설명 (선택)"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full border rounded-lg px-3 py-2"
            />

            <div>
              <label className="block text-sm mb-1">상품 이미지</label>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="w-full text-sm"
              />
              {uploading && <p className="text-sm text-gray-500 mt-1">업로드 중...</p>}
              {form.image_url && (
                <img src={form.image_url} alt="미리보기" className="mt-2 w-24 h-24 object-cover rounded" />
              )}
            </div>

            <input
              type="date"
              value={form.sale_date}
              onChange={(e) => setForm({ ...form, sale_date: e.target.value })}
              className="w-full border rounded-lg px-3 py-2"
            />
            <div className="flex gap-3">
              <input
                type="number"
                placeholder="가격"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full border rounded-lg px-3 py-2"
                required
              />
              <input
                type="number"
                placeholder="재고"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="w-full border rounded-lg px-3 py-2"
                required
              />
            </div>
            <PublishControl value={publish} onChange={setPublish} saleDate={form.sale_date} />
            <button
              type="submit"
              disabled={publishInvalid(publish)}
              className="bg-black text-white px-4 py-2 rounded-lg text-sm disabled:opacity-40"
            >
              {editingId ? '수정하기' : '추가하기'}
            </button>
          </form>
        )}

        <div className="space-y-3">
          {products.length === 0 ? (
            <p className="text-gray-500">해당 날짜에 상품이 없습니다.</p>
          ) : (
            products.map((product) => (
              <div key={product.id} className="bg-white p-4 rounded-xl border flex justify-between items-center">
                <div className="flex items-center gap-3">
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="w-12 h-12 object-cover rounded"
                    />
                  )}
                  <div>
                    <p className="font-medium">{product.name}</p>
                    <p className="text-sm text-gray-500">
                      {product.price.toLocaleString()}원 · 재고 {product.stock}개
                    </p>
                    <p className="text-xs text-gray-400">
                      {product.sale_date}
                      {isScheduledFuture(product.publish_at) && product.publish_at && (
                        <span className="ml-2 px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">
                          예약 {publishLabel(product.publish_at, product.sale_date)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => startEdit(product)}
                    className="text-xs px-3 py-1 rounded-full bg-blue-100 text-blue-700"
                  >
                    수정
                  </button>
                  <button
                    onClick={() => saveAsTemplate(product)}
                    className="text-xs px-3 py-1 rounded-full bg-gray-100 text-gray-700"
                  >
                    템플릿 저장
                  </button>
                  <button
                    onClick={() => deleteProduct(product.id)}
                    className="text-xs px-3 py-1 rounded-full bg-red-100 text-red-700"
                  >
                    삭제
                  </button>
                  <button
                    onClick={() => toggleActive(product.id, product.is_active)}
                    className={`text-xs px-3 py-1 rounded-full ${
                      product.is_active
                        ? 'bg-green-100 text-green-700'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {product.is_active ? '판매중' : '숨김'}
                  </button>
                  <input
                    type="number"
                    defaultValue={product.stock}
                    onBlur={(e) => updateStock(product.id, Number(e.target.value))}
                    className="w-16 border rounded px-2 py-1 text-sm text-center"
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </main>
  )
}