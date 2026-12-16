-- (선택) place_order 채널 보호 (2026-12-16) — 초안, 운영에 적용하지 않음
-- place_order를 다시 정의합니다: 기존 내용은 그대로 두고, p_channel이 'kiosk' 또는 'pos'인데
-- 호출자가 anon/authenticated(브라우저)이면 channel_not_allowed로 거부하는 검사만 추가했습니다.
-- 웹(web)·카톡(kakao) 주문은 달라지지 않습니다. 서버 전용 함수 kiosk_checkout·pos_checkout은
-- service_role 요청 안에서 부르므로 그대로 동작합니다.
-- 주의: 기존 함수를 바꾸므로 추가형 마이그레이션이 아닙니다. 적용하려면 차니 님 승인이 필요합니다.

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
  -- 채널 보호: 키오스크·POS 주문은 서버(service_role)에서만 만들 수 있습니다.
  -- 요청 역할은 PostgREST가 넣는 JWT role로 봅니다(SECURITY DEFINER 안에서도 요청 값은 그대로).
  -- JWT가 없으면(DB 직접 접속) SET ROLE로 바뀐 role 값을 봅니다. 바꾸지 않았으면 DB 소유자 접속이라 막지 않습니다.
  v_req_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    nullif(current_setting('role', true), 'none')
  );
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
  IF lower(coalesce(btrim(p_channel), '')) IN ('kiosk', 'pos') AND v_req_role IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'channel_not_allowed: %', btrim(p_channel) USING ERRCODE = 'P0001';
  END IF;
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

-- 권한은 기존과 같게 유지
REVOKE ALL ON FUNCTION public.place_order(text, text, jsonb, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order(text, text, jsonb, text, text, text, text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
