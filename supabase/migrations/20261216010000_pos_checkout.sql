-- 매장 POS 계산 (2026-12-16) — 추가형 마이그레이션
-- 새 함수 3개만 만듭니다. 기존 함수·테이블·제약은 바꾸지 않습니다. 모두 service_role(서버 API) 전용입니다.
--
-- • pos_checkout(p_items, p_payment_method, p_idempotency_key, p_cash_received)
--     직원 계산: place_order(channel 'pos')로 주문·재고 차감을 하고, 같은 트랜잭션에서
--     결제완료(payment_status 'paid', payment_method, paid_at)와 픽업완료(status 'completed')로 바꿉니다.
--     오늘(한국 시간) 판매 상품만 받습니다. 같은 키로 다시 부르면 처음 주문을 그대로 돌려줍니다(재고 다시 안 줄어듦).
-- • pos_settle_order(p_order_id, p_payment_method, p_picked_up)
--     예약 주문(웹·카톡·키오스크) 매장 결제/픽업 처리. 이미 결제된 주문은 결제 정보를 덮어쓰지 않습니다.
-- • pos_cancel_order(p_order_id)
--     POS 계산 취소(환불): 상태 'cancelled', 결제완료였으면 'refunded', 재고 복구. channel 'pos' 주문만.

CREATE OR REPLACE FUNCTION public.pos_order_json(p_order_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', o.id,
    'order_number', o.order_number,
    'customer_name', o.customer_name,
    'channel', o.channel,
    'status', o.status,
    'payment_status', o.payment_status,
    'payment_method', o.payment_method,
    'paid_at', o.paid_at,
    'total_amount', o.total_amount,
    'sale_date', o.sale_date,
    'pickup_code', o.pickup_code,
    'pickup_time', o.pickup_time,
    'memo', o.memo,
    'created_at', o.created_at,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.product_name, 'price', i.price,
                                          'quantity', i.quantity) ORDER BY i.created_at, i.id)
      FROM public.order_items i WHERE i.order_id = o.id), '[]'::jsonb)
  )
  FROM public.orders o WHERE o.id = p_order_id
$$;

CREATE OR REPLACE FUNCTION public.pos_checkout(
  p_items jsonb,
  p_payment_method text,
  p_idempotency_key text,
  p_cash_received integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_res jsonb;
  v_id uuid;
  v_total integer;
  v_memo text;
BEGIN
  IF p_payment_method IS NULL OR p_payment_method NOT IN ('card', 'cash') THEN
    RAISE EXCEPTION 'invalid_payment_method' USING ERRCODE = 'P0001';
  END IF;
  IF nullif(btrim(coalesce(p_idempotency_key, '')), '') IS NULL THEN
    RAISE EXCEPTION 'invalid_idempotency_key' USING ERRCODE = 'P0001';
  END IF;

  v_res := public.place_order('매장 POS', '000-0000-0000', p_items, '매장 계산', '매장 POS 계산', 'pos', p_idempotency_key);
  v_id := (v_res->>'order_id')::uuid;

  IF coalesce((v_res->>'idempotent_replay')::boolean, false) THEN
    RETURN public.pos_order_json(v_id) || jsonb_build_object('idempotent_replay', true);
  END IF;

  -- POS는 오늘 판매 상품만 (place_order는 4일 뒤까지 받으므로 여기서 한 번 더 막습니다. 예외 → 전체 되돌림)
  IF (v_res->>'sale_date')::date IS DISTINCT FROM v_today THEN
    RAISE EXCEPTION 'not_on_sale_today: %', coalesce(v_res->'items'->0->>'name', '') USING ERRCODE = 'P0001';
  END IF;

  v_total := (v_res->>'total_amount')::integer;
  IF p_payment_method = 'cash' AND p_cash_received IS NOT NULL THEN
    IF p_cash_received < v_total THEN
      RAISE EXCEPTION 'cash_not_enough' USING ERRCODE = 'P0001';
    END IF;
    v_memo := format('매장 POS 계산 · 받은 현금 %s원 · 거스름돈 %s원', p_cash_received, p_cash_received - v_total);
  END IF;

  UPDATE public.orders
     SET payment_status = 'paid', payment_method = p_payment_method, paid_at = now(),
         status = 'completed', memo = coalesce(v_memo, memo), updated_at = now()
   WHERE id = v_id;

  RETURN public.pos_order_json(v_id) || jsonb_build_object('idempotent_replay', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.pos_settle_order(p_order_id uuid, p_payment_method text DEFAULT NULL, p_picked_up boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v public.orders%ROWTYPE;
BEGIN
  SELECT * INTO v FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0001'; END IF;
  IF v.status = 'cancelled' THEN RAISE EXCEPTION 'order_cancelled' USING ERRCODE = 'P0001'; END IF;
  IF v.payment_status = 'refunded' THEN RAISE EXCEPTION 'order_refunded' USING ERRCODE = 'P0001'; END IF;

  IF v.payment_status = 'unpaid' THEN
    IF p_payment_method IS NULL OR p_payment_method NOT IN ('card', 'cash') THEN
      RAISE EXCEPTION 'invalid_payment_method' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.orders SET payment_status = 'paid', payment_method = p_payment_method, paid_at = now(), updated_at = now()
     WHERE id = p_order_id;
  END IF;

  IF coalesce(p_picked_up, false) AND v.status <> 'completed' THEN
    UPDATE public.orders SET status = 'completed', updated_at = now() WHERE id = p_order_id;
  END IF;

  RETURN public.pos_order_json(p_order_id) || jsonb_build_object('was_paid', v.payment_status = 'paid');
END;
$$;

CREATE OR REPLACE FUNCTION public.pos_cancel_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v public.orders%ROWTYPE;
  r record;
BEGIN
  SELECT * INTO v FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(v.channel, '') <> 'pos' THEN RAISE EXCEPTION 'not_pos_order' USING ERRCODE = 'P0001'; END IF;
  IF v.status = 'cancelled' THEN RAISE EXCEPTION 'already_cancelled' USING ERRCODE = 'P0001'; END IF;

  UPDATE public.orders
     SET status = 'cancelled',
         payment_status = CASE WHEN payment_status = 'paid' THEN 'refunded' ELSE payment_status END,
         updated_at = now()
   WHERE id = p_order_id;

  -- 재고 복구 (잠금 순서를 place_order와 같게: 상품 id 순)
  FOR r IN
    SELECT i.product_id, sum(i.quantity)::integer AS qty FROM public.order_items i
    WHERE i.order_id = p_order_id AND i.product_id IS NOT NULL
    GROUP BY i.product_id ORDER BY i.product_id
  LOOP
    UPDATE public.products SET stock = stock + r.qty WHERE id = r.product_id;
  END LOOP;

  RETURN public.pos_order_json(p_order_id);
END;
$$;

REVOKE ALL ON FUNCTION public.pos_order_json(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_checkout(jsonb, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_settle_order(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_cancel_order(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_order_json(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.pos_checkout(jsonb, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.pos_settle_order(uuid, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.pos_cancel_order(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
