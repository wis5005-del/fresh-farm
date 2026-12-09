-- 보안 강화 1단계 (추가만 함, 기존 동작을 깨지 않음 · 바로 적용 가능)
-- 고객 화면과 키오스크가 테이블에 직접 접근하지 않고 쓸 수 있는 "정해진 길"을 만듭니다.
--   • public_products(p_date)         : 오늘(KST) 공개된 판매 상품. 매입가(cost_price) 없음
--   • public_products_by_ids(p_ids)   : 장바구니·주문 화면용. 공개된 판매 상품만, 매입가 없음
--   • place_order(...)                : 주문 생성. 가격·재고·공개 여부를 DB에서 검사하고 재고를 차감
--   • order_receipt(p_order_id)       : 주문 완료 화면용 (주문 id = 추측 불가능한 UUID). 연락처는 가려서
--   • lookup_order(p_order_number, p_phone) : 주문번호 + 연락처가 모두 맞을 때만
-- 2단계(20261210020000_rls_lockdown.sql)에서 anon의 테이블 직접 접근을 막습니다.

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS channel text;
COMMENT ON COLUMN public.orders.channel IS '주문 경로: web | kiosk | 기타';

-- ───────── 공개 상품 (매입가 제외) ─────────
DROP FUNCTION IF EXISTS public.public_products(date);
CREATE FUNCTION public.public_products(p_date date DEFAULT NULL)
RETURNS TABLE (
  id uuid, name text, description text, price integer, stock integer, image_url text,
  is_active boolean, sale_date date, publish_at timestamptz, sort_order integer,
  tax_type text, barcode text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.id, p.name, p.description, p.price, p.stock, p.image_url, p.is_active, p.sale_date,
         p.publish_at, p.sort_order, p.tax_type, p.barcode, p.created_at
  FROM public.products p
  WHERE p.is_active
    AND p.sale_date = COALESCE(p_date, (now() AT TIME ZONE 'Asia/Seoul')::date)
    AND (p.publish_at IS NULL OR p.publish_at <= now())
  ORDER BY p.sort_order ASC NULLS LAST, p.created_at ASC
$$;

CREATE OR REPLACE FUNCTION public.public_products_by_ids(p_ids uuid[])
RETURNS TABLE (
  id uuid, name text, description text, price integer, stock integer, image_url text,
  is_active boolean, sale_date date, publish_at timestamptz, sort_order integer,
  tax_type text, barcode text, created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.id, p.name, p.description, p.price, p.stock, p.image_url, p.is_active, p.sale_date,
         p.publish_at, p.sort_order, p.tax_type, p.barcode, p.created_at
  FROM public.products p
  WHERE p.id = ANY(p_ids)
    AND p.is_active
    AND (p.publish_at IS NULL OR p.publish_at <= now())
$$;

-- ───────── 주문 생성 ─────────
-- p_items: [{"product_id": "<uuid>", "quantity": 2}, ...]  (가격은 보내도 무시하고 DB 값을 씁니다)
-- 실패 시 오류 메시지(앞부분이 코드): invalid_name, invalid_phone, invalid_items, invalid_quantity,
--   product_unavailable, product_not_published, not_on_sale_today, out_of_stock
CREATE OR REPLACE FUNCTION public.place_order(
  p_customer_name text,
  p_customer_phone text,
  p_items jsonb,
  p_pickup_time text DEFAULT NULL,
  p_memo text DEFAULT NULL,
  p_channel text DEFAULT 'web'
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_phone text := btrim(coalesce(p_customer_phone, ''));
  v_digits text := regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g');
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_order_id uuid;
  v_number text;
  v_total bigint := 0;
  v_item jsonb;
  v_pid uuid;
  v_qty integer;
  p record;
  v_lines jsonb := '[]'::jsonb;
BEGIN
  IF length(v_name) < 1 OR length(v_name) > 40 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE = 'P0001'; END IF;
  IF length(v_digits) < 9 OR length(v_digits) > 12 OR length(v_phone) > 20 THEN
    RAISE EXCEPTION 'invalid_phone' USING ERRCODE = 'P0001';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'invalid_items' USING ERRCODE = 'P0001';
  END IF;

  -- 같은 상품이 여러 번 오면 합칩니다
  FOR v_pid, v_qty IN
    SELECT (e->>'product_id')::uuid, sum((e->>'quantity')::integer)::integer
    FROM jsonb_array_elements(p_items) e
    GROUP BY 1
    ORDER BY 1  -- 잠금 순서 고정(교착 방지)
  LOOP
    IF v_pid IS NULL OR v_qty IS NULL OR v_qty < 1 OR v_qty > 99 THEN
      RAISE EXCEPTION 'invalid_quantity' USING ERRCODE = 'P0001';
    END IF;
    SELECT pr.id, pr.name, pr.price, pr.stock, pr.is_active, pr.sale_date, pr.publish_at
      INTO p FROM public.products pr WHERE pr.id = v_pid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'product_unavailable: %', v_pid USING ERRCODE = 'P0001';
    END IF;
    IF NOT p.is_active THEN
      RAISE EXCEPTION 'product_unavailable: %', p.name USING ERRCODE = 'P0001';
    END IF;
    IF p.publish_at IS NOT NULL AND p.publish_at > now() THEN
      RAISE EXCEPTION 'product_not_published: %', p.name USING ERRCODE = 'P0001';
    END IF;
    IF p.sale_date IS DISTINCT FROM v_today THEN
      RAISE EXCEPTION 'not_on_sale_today: %', p.name USING ERRCODE = 'P0001';
    END IF;
    IF p.stock < v_qty THEN
      RAISE EXCEPTION 'out_of_stock: % (남은 수량 %)', p.name, p.stock USING ERRCODE = 'P0001';
    END IF;
    v_total := v_total + p.price::bigint * v_qty;
    v_lines := v_lines || jsonb_build_object('product_id', p.id, 'name', p.name, 'price', p.price, 'quantity', v_qty);
  END LOOP;

  -- 주문번호: ORD- + 8자리 (겹치면 다시)
  LOOP
    v_number := 'ORD-' || lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.order_number = v_number);
  END LOOP;

  INSERT INTO public.orders (customer_name, customer_phone, pickup_time, memo, total_amount, status, order_number, channel)
  VALUES (v_name, v_phone, nullif(left(btrim(coalesce(p_pickup_time, '')), 40), ''), nullif(left(btrim(coalesce(p_memo, '')), 300), ''),
          v_total, 'pending', v_number, left(coalesce(nullif(btrim(p_channel), ''), 'web'), 20))
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price)
    VALUES (v_order_id, (v_item->>'product_id')::uuid, v_item->>'name', (v_item->>'quantity')::integer, (v_item->>'price')::integer);
    UPDATE public.products SET stock = stock - (v_item->>'quantity')::integer WHERE id = (v_item->>'product_id')::uuid;
  END LOOP;

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total_amount', v_total, 'items', v_lines);
END;
$$;

-- ───────── 주문 조회 (고객) ─────────
CREATE OR REPLACE FUNCTION public.order_receipt(p_order_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name,
    'customer_phone', regexp_replace(o.customer_phone, '.(?=.{4})', '*', 'g'),
    'pickup_time', o.pickup_time, 'memo', o.memo, 'status', o.status, 'total_amount', o.total_amount,
    'created_at', o.created_at,
    'order_items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'product_name', i.product_name, 'quantity', i.quantity, 'price', i.price) ORDER BY i.created_at)
                             FROM public.order_items i WHERE i.order_id = o.id), '[]'::jsonb))
  FROM public.orders o WHERE o.id = p_order_id
$$;

CREATE OR REPLACE FUNCTION public.lookup_order(p_order_number text, p_phone text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name,
    'pickup_time', o.pickup_time, 'status', o.status, 'total_amount', o.total_amount, 'created_at', o.created_at,
    'order_items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'product_name', i.product_name, 'quantity', i.quantity, 'price', i.price) ORDER BY i.created_at)
                             FROM public.order_items i WHERE i.order_id = o.id), '[]'::jsonb))
  FROM public.orders o
  WHERE upper(btrim(o.order_number)) = upper(btrim(p_order_number))
    AND length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 9
    AND regexp_replace(o.customer_phone, '\D', '', 'g') = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.public_products(date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_products_by_ids(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.place_order(text, text, jsonb, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.order_receipt(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lookup_order(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_products(date) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_products_by_ids(uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.place_order(text, text, jsonb, text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.order_receipt(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lookup_order(text, text) TO anon, authenticated, service_role;

-- 기존 함수 search_path 고정 (보안 권고 function_search_path_mutable)
ALTER FUNCTION public.unpublished_product_ids(uuid[]) SET search_path = public;
ALTER FUNCTION public.block_unpublished_order_items() SET search_path = public;
ALTER FUNCTION public.snapshot_order_item_cost() SET search_path = public;
ALTER FUNCTION public.sales_daily(date, date) SET search_path = public;
ALTER FUNCTION public.sales_missing_cost(date, date) SET search_path = public;
ALTER FUNCTION public.apply_product_cost_to_orders(uuid, integer, text, boolean) SET search_path = public;
ALTER FUNCTION public.product_templates_touch_updated_at() SET search_path = public;
ALTER FUNCTION public.update_updated_at() SET search_path = public;

-- 관리자 로그인 시도 기록 (서버만 사용, anon 접근 없음)
CREATE TABLE IF NOT EXISTS public.admin_login_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ip text NOT NULL,
  ok boolean NOT NULL DEFAULT false,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_login_attempts_ip_at ON public.admin_login_attempts (ip, at DESC);
ALTER TABLE public.admin_login_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_login_attempts FROM anon, authenticated;
GRANT ALL ON public.admin_login_attempts TO service_role;

NOTIFY pgrst, 'reload schema';
