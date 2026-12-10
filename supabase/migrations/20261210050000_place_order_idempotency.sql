-- place_order 멱등키(중복 주문 방지)
-- 같은 p_idempotency_key 로 다시 부르면(네트워크 재시도·더블탭·새로고침) 새 주문을 만들지 않고 처음 만든 주문을 그대로 돌려줍니다.
-- 키를 안 보내는 기존 호출(키오스크 등)은 지금처럼 동작합니다. 여러 번 실행해도 안전합니다. 추가형(되돌리기 쉬움).
--
-- 호출 규격 (PostgREST rpc/place_order, 이름 있는 인자):
--   p_customer_name text, p_customer_phone text, p_items jsonb,
--   p_pickup_time text DEFAULT NULL, p_memo text DEFAULT NULL, p_channel text DEFAULT 'web',
--   p_idempotency_key text DEFAULT NULL          -- 새로 추가 (1~100자, 영문·숫자·-_:. 만)
-- 반환: jsonb { order_id, order_number, total_amount, items:[{product_id,name,price,quantity}], idempotent_replay? }
--   idempotent_replay=true 는 "이미 만들어 둔 주문을 돌려준 것"일 때만 들어갑니다 (재고는 다시 줄지 않음).
-- 오류: invalid_idempotency_key (형식 오류) / idempotency_key_conflict (같은 키를 다른 연락처가 사용)

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS orders_idempotency_key_key ON public.orders (idempotency_key) WHERE idempotency_key IS NOT NULL;

-- 기존 6개 인자 버전을 지우고 7개 인자(마지막이 기본값 NULL) 버전으로 교체합니다.
-- (두 개를 함께 두면 이름 있는 인자 호출이 모호해져 PostgREST가 오류를 냅니다)
DROP FUNCTION IF EXISTS public.place_order(text, text, jsonb, text, text, text);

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
    SELECT o.id, o.order_number, o.total_amount, o.customer_phone INTO v_prev
      FROM public.orders o WHERE o.idempotency_key = v_key;
    IF FOUND THEN
      IF regexp_replace(coalesce(v_prev.customer_phone, ''), '\D', '', 'g') <> v_digits THEN
        RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = 'P0001';
      END IF;
      RETURN jsonb_build_object(
        'order_id', v_prev.id, 'order_number', v_prev.order_number, 'total_amount', v_prev.total_amount,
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

  INSERT INTO public.orders (customer_name, customer_phone, pickup_time, memo, total_amount, status, order_number, channel, idempotency_key)
  VALUES (v_name, v_phone, nullif(left(btrim(coalesce(p_pickup_time, '')), 40), ''), nullif(left(btrim(coalesce(p_memo, '')), 300), ''),
          v_total, 'pending', v_number, left(coalesce(nullif(btrim(p_channel), ''), 'web'), 20), v_key)
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_lines) LOOP
    INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price)
    VALUES (v_order_id, (v_item->>'product_id')::uuid, v_item->>'name', (v_item->>'quantity')::integer, (v_item->>'price')::integer);
    UPDATE public.products SET stock = stock - (v_item->>'quantity')::integer WHERE id = (v_item->>'product_id')::uuid;
  END LOOP;

  RETURN jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total_amount', v_total, 'items', v_lines);
END;
$$;

REVOKE ALL ON FUNCTION public.place_order(text, text, jsonb, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(text, text, jsonb, text, text, text, text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
