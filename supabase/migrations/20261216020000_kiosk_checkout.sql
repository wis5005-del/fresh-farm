-- 키오스크 매장 계산 서버 처리 (2026-12-16) — 추가형 마이그레이션
-- 새 함수 1개만 만듭니다. 기존 함수·테이블·제약은 바꾸지 않습니다. service_role(서버 API /api/kiosk/checkout) 전용입니다.
--
-- • kiosk_checkout(p_items, p_idempotency_key, p_payment_method)
--     키오스크 "매장 상품 계산": place_order(channel 'kiosk')로 주문·재고 차감을 하고, 같은 트랜잭션에서
--     결제완료(payment_status 'paid', payment_method 'card', paid_at)와 픽업완료(status 'completed')로 바꿉니다.
--     키오스크는 카드 전용: p_payment_method는 'card'만 받고 그 밖은 invalid_payment_method.
--     오늘(한국 시간) 판매 상품만 받습니다(place_order는 4일 뒤까지 받아서, 아니면 not_on_sale_today로 전체 되돌림).
--     같은 키로 다시 부르면 처음 주문을 그대로 돌려줍니다(재고 다시 안 줄어듦, 결제 상태도 다시 안 바꿈).
--     돌려주는 모양은 place_order와 같습니다: {order_id, order_number, total_amount, sale_date, items[, idempotent_replay]}

CREATE OR REPLACE FUNCTION public.kiosk_checkout(
  p_items jsonb,
  p_idempotency_key text,
  p_payment_method text DEFAULT 'card'
)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_res jsonb;
  v_id uuid;
  v_channel text;
BEGIN
  IF v_key IS NULL OR v_key !~ '^[A-Za-z0-9_.:-]{1,100}$' THEN
    RAISE EXCEPTION 'invalid_idempotency_key' USING ERRCODE = 'P0001';
  END IF;
  IF p_payment_method IS NULL OR p_payment_method <> 'card' THEN
    RAISE EXCEPTION 'invalid_payment_method' USING ERRCODE = 'P0001';
  END IF;

  v_res := public.place_order('키오스크', '000-0000-0000', p_items, '지금 ' || to_char(now() AT TIME ZONE 'Asia/Seoul', 'HH24:MI'),
                              '키오스크 현장결제', 'kiosk', v_key);
  v_id := (v_res->>'order_id')::uuid;

  IF coalesce((v_res->>'idempotent_replay')::boolean, false) THEN
    -- 같은 키를 다른 경로(POS 등)가 먼저 썼으면 그 주문을 키오스크 주문처럼 돌려주지 않습니다
    SELECT o.channel INTO v_channel FROM public.orders o WHERE o.id = v_id;
    IF v_channel IS DISTINCT FROM 'kiosk' THEN
      RAISE EXCEPTION 'idempotency_key_conflict' USING ERRCODE = 'P0001';
    END IF;
    RETURN v_res;
  END IF;

  -- 키오스크 매장 계산은 오늘 판매 상품만 (예외 → 주문·재고 차감 모두 되돌림)
  IF (v_res->>'sale_date')::date IS DISTINCT FROM v_today THEN
    RAISE EXCEPTION 'not_on_sale_today: %', coalesce(v_res->'items'->0->>'name', '') USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.orders
     SET payment_status = 'paid', payment_method = p_payment_method, paid_at = now(),
         status = 'completed', updated_at = now()
   WHERE id = v_id;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.kiosk_checkout(jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kiosk_checkout(jsonb, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
