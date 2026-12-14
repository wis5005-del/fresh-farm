-- 홈 날짜별 탭 (오늘 + 앞으로 4일 미리 주문) — 추가형 · 기존(운영) 코드와 호환
-- 되돌리기: supabase/rollback/20261214010000_date_tabs_rollback.sql
--
-- 1) public_products_range(p_from, p_days=5)   : 오늘(KST, p_from 생략 시)부터 5일 공개 판매 상품. public_products와 같은 열. 매입가 없음
-- 2) public_sale_date_counts(p_from, p_days=5) : 같은 범위의 날짜별 주문 가능한 상품 수 (상품 없는 날도 0으로)
--    p_from은 public_products(p_date)처럼 다른 날짜를 볼 때(테스트 2099 데이터 등)만 씁니다. 주문 가능 범위는 place_order가 따로 검사해요.
-- 3) place_order (인자·반환 규격 그대로) :
--      - "오늘 판매 상품만" → "오늘~+4일 판매 상품" 허용 (범위 밖이면 기존과 같은 not_on_sale_today 오류)
--      - 한 주문의 상품은 모두 같은 판매일이어야 함 (다르면 mixed_sale_dates)
--      - 주문에 픽업 날짜(orders.sale_date, 기존 열) 저장. 반환 JSON에 sale_date 추가
--      - 멱등키(p_idempotency_key) 동작은 그대로
--    기존 운영 화면은 오늘 상품만 담으므로 동작이 바뀌지 않아요. 키오스크(오늘 상품) 호출도 그대로 됩니다.
-- 4) order_pickup_date(order_id)        : 주문 픽업 날짜 = orders.sale_date → (없으면) 주문 상품의 판매일 → (없으면) 주문 접수일(KST)
-- 5) order_public_json / order_receipt  : 응답에 pickup_date 키만 추가 (기존 키 그대로)

-- ───────── 1) 공개 상품: 오늘~+4일 ─────────
DROP FUNCTION IF EXISTS public.public_products_range(integer);
DROP FUNCTION IF EXISTS public.public_sale_date_counts(integer);
CREATE OR REPLACE FUNCTION public.public_products_range(p_from date DEFAULT NULL, p_days integer DEFAULT 5)
RETURNS TABLE (
  id uuid, name text, description text, price integer, stock integer, image_url text,
  is_active boolean, sale_date date, publish_at timestamptz, sort_order integer,
  tax_type text, barcode text, created_at timestamptz,
  storage_type text, storage_note text, origin text, origin_note text, weight text, composition text,
  shelf_life_days integer, expiry_note text, today_only boolean, review_count integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH t AS (SELECT coalesce(p_from, (now() AT TIME ZONE 'Asia/Seoul')::date) AS today,
                    least(greatest(coalesce(p_days, 5), 1), 7) AS n)
  SELECT p.id, p.name, p.description, p.price, p.stock, p.image_url, p.is_active, p.sale_date,
         p.publish_at, p.sort_order, p.tax_type, p.barcode, p.created_at,
         p.storage_type, p.storage_note, p.origin, p.origin_note, p.weight, p.composition,
         p.shelf_life_days, p.expiry_note, p.today_only, public.product_review_count(p.id, p.name)
  FROM public.products p, t
  WHERE p.is_active
    AND p.sale_date BETWEEN t.today AND t.today + (t.n - 1)
    AND (p.publish_at IS NULL OR p.publish_at <= now())
  ORDER BY p.sale_date ASC, p.sort_order ASC NULLS LAST, p.created_at ASC
$$;

-- ───────── 2) 날짜별 상품 수 ─────────
CREATE OR REPLACE FUNCTION public.public_sale_date_counts(p_from date DEFAULT NULL, p_days integer DEFAULT 5)
RETURNS TABLE (sale_date date, product_count integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH t AS (SELECT coalesce(p_from, (now() AT TIME ZONE 'Asia/Seoul')::date) AS today,
                    least(greatest(coalesce(p_days, 5), 1), 7) AS n),
  d AS (SELECT (t.today + g)::date AS day FROM t, generate_series(0, t.n - 1) g)
  SELECT d.day,
         (SELECT count(*)::integer FROM public.products p
           WHERE p.is_active AND p.sale_date = d.day
             AND (p.publish_at IS NULL OR p.publish_at <= now()))
  FROM d
  ORDER BY d.day
$$;

-- ───────── 4) 주문 픽업 날짜 ─────────
CREATE OR REPLACE FUNCTION public.order_pickup_date(p_order_id uuid)
RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(
    o.sale_date,
    (SELECT min(pr.sale_date) FROM public.order_items i JOIN public.products pr ON pr.id = i.product_id WHERE i.order_id = o.id),
    (o.created_at AT TIME ZONE 'Asia/Seoul')::date)
  FROM public.orders o WHERE o.id = p_order_id
$$;

-- ───────── 3) 주문 생성 ─────────
CREATE OR REPLACE FUNCTION public.place_order(
  p_customer_name text,
  p_customer_phone text,
  p_items jsonb,
  p_pickup_time text DEFAULT NULL,
  p_memo text DEFAULT NULL,
  p_channel text DEFAULT 'web',
  p_idempotency_key text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(coalesce(p_customer_name, ''));
  v_phone text := btrim(coalesce(p_customer_phone, ''));
  v_digits text := regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g');
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_sale date;
  v_order_id uuid;
  v_number text;
  v_total bigint := 0;
  v_item jsonb;
  v_pid uuid;
  v_qty integer;
  p record;
  v_prev record;
  v_lines jsonb := '[]'::jsonb;
BEGIN
  IF length(v_name) < 1 OR length(v_name) > 40 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE = 'P0001'; END IF;
  IF length(v_digits) < 9 OR length(v_digits) > 12 OR length(v_phone) > 20 THEN
    RAISE EXCEPTION 'invalid_phone' USING ERRCODE = 'P0001';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 30 THEN
    RAISE EXCEPTION 'invalid_items' USING ERRCODE = 'P0001';
  END IF;

  -- 멱등키: 같은 키가 동시에 들어와도 한 번에 하나씩 처리 → 먼저 만든 주문을 그대로 돌려줍니다
  IF v_key IS NOT NULL THEN
    IF v_key !~ '^[A-Za-z0-9_.:-]{1,100}$' THEN RAISE EXCEPTION 'invalid_idempotency_key' USING ERRCODE = 'P0001'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('place_order:' || v_key, 0));
    SELECT o.id, o.order_number, o.total_amount, o.customer_phone, o.sale_date INTO v_prev
      FROM public.orders o WHERE o.idempotency_key = v_key;
    IF FOUND THEN
      IF regexp_replace(coalesce(v_prev.customer_phone, ''), '\D', '', 'g') <> v_digits THEN
        RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = 'P0001';
      END IF;
      RETURN jsonb_build_object(
        'order_id', v_prev.id, 'order_number', v_prev.order_number, 'total_amount', v_prev.total_amount,
        'sale_date', v_prev.sale_date,
        'items', coalesce((SELECT jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.product_name, 'price', i.price, 'quantity', i.quantity) ORDER BY i.created_at, i.id)
                           FROM public.order_items i WHERE i.order_id = v_prev.id), '[]'::jsonb),
        'idempotent_replay', true);
    END IF;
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
    -- 오늘부터 4일 뒤까지 판매(픽업)하는 상품만 (범위 밖은 기존과 같은 오류 코드)
    IF p.sale_date IS NULL OR p.sale_date < v_today OR p.sale_date > v_today + 4 THEN
      RAISE EXCEPTION 'not_on_sale_today: %', p.name USING ERRCODE = 'P0001';
    END IF;
    -- 한 주문 = 픽업 날짜 하나
    IF v_sale IS NULL THEN
      v_sale := p.sale_date;
    ELSIF v_sale <> p.sale_date THEN
      RAISE EXCEPTION 'mixed_sale_dates: %', p.name USING ERRCODE = 'P0001';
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

  INSERT INTO public.orders (customer_name, customer_phone, pickup_time, memo, total_amount, status, order_number, channel, idempotency_key, sale_date)
  VALUES (v_name, v_phone, nullif(left(btrim(coalesce(p_pickup_time, '')), 40), ''), nullif(left(btrim(coalesce(p_memo, '')), 300), ''),
          v_total, 'pending', v_number, left(coalesce(nullif(btrim(p_channel), ''), 'web'), 20), v_key, v_sale)
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price)
    VALUES (v_order_id, (v_item->>'product_id')::uuid, v_item->>'name', (v_item->>'quantity')::integer, (v_item->>'price')::integer);
    UPDATE public.products SET stock = stock - (v_item->>'quantity')::integer WHERE id = (v_item->>'product_id')::uuid;
  END LOOP;

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total_amount', v_total, 'sale_date', v_sale, 'items', v_lines);
END;
$$;

-- ───────── 5) 손님용 주문 JSON: pickup_date 추가 ─────────
CREATE OR REPLACE FUNCTION public.order_public_json(p_order_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name,
    'customer_phone', regexp_replace(o.customer_phone, '.(?=.{4})', '*', 'g'),
    'pickup_time', o.pickup_time, 'status', o.status, 'total_amount', o.total_amount, 'created_at', o.created_at,
    'pickup_date', public.order_pickup_date(o.id),
    'order_items', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', i.id, 'product_name', i.product_name, 'quantity', i.quantity,
                                          'price', i.price, 'image_url', pr.image_url) ORDER BY i.created_at)
      FROM public.order_items i LEFT JOIN public.products pr ON pr.id = i.product_id
      WHERE i.order_id = o.id), '[]'::jsonb))
  FROM public.orders o WHERE o.id = p_order_id
$$;

CREATE OR REPLACE FUNCTION public.order_receipt(p_order_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name,
    'customer_phone', regexp_replace(o.customer_phone, '.(?=.{4})', '*', 'g'),
    'pickup_time', o.pickup_time, 'memo', o.memo, 'status', o.status, 'total_amount', o.total_amount,
    'created_at', o.created_at,
    'pickup_date', public.order_pickup_date(o.id),
    'order_items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'product_name', i.product_name, 'quantity', i.quantity, 'price', i.price) ORDER BY i.created_at)
                             FROM public.order_items i WHERE i.order_id = o.id), '[]'::jsonb))
  FROM public.orders o WHERE o.id = p_order_id
$$;

REVOKE ALL ON FUNCTION public.public_products_range(date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_sale_date_counts(date, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.order_pickup_date(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.place_order(text, text, jsonb, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.order_public_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.order_receipt(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_products_range(date, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_sale_date_counts(date, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.order_pickup_date(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.place_order(text, text, jsonb, text, text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.order_public_json(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.order_receipt(uuid) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
