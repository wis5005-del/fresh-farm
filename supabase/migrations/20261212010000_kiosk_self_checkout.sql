-- 키오스크 셀프 계산 (2026-12-12)
-- • orders: 결제 상태(payment_status) · 결제 수단(payment_method) · 결제 시각(paid_at)
-- • product_templates: 바코드(barcode) — 라이브러리에서 상품을 올릴 때 이어받습니다
-- • products: (판매일, 바코드) 조회 인덱스
-- • kiosk_lookup_orders(p_query): 키오스크 "예약 주문 찾기" (이름 가림, 연락처·메모 없음, 주문 생성·재고 변경 없음)
-- 기존 함수(place_order, kakao_apply_order 등)는 열 이름을 지정해 INSERT하므로 기본값('unpaid')으로 그대로 동작합니다.

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'unpaid';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_method text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_payment_status_check') THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_payment_status_check
      CHECK (payment_status IN ('unpaid', 'paid', 'refunded'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_payment_method_check') THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_payment_method_check
      CHECK (payment_method IS NULL OR payment_method IN ('card', 'cash', 'transfer', 'other'));
  END IF;
END $$;

COMMENT ON COLUMN public.orders.payment_status IS '결제 상태: unpaid(미결제, 기본) | paid(결제완료) | refunded(환불)';
COMMENT ON COLUMN public.orders.payment_method IS '결제 수단: card | cash | transfer | other (미결제면 NULL)';
COMMENT ON COLUMN public.orders.paid_at IS '결제완료로 바꾼 시각';

ALTER TABLE public.product_templates ADD COLUMN IF NOT EXISTS barcode text;
COMMENT ON COLUMN public.product_templates.barcode IS '상품 바코드 (라이브러리에서 올릴 때 products.barcode로 복사)';

CREATE INDEX IF NOT EXISTS products_sale_date_barcode ON public.products (sale_date, barcode) WHERE barcode IS NOT NULL;

-- 이름 가리기: 홍길동 → 홍*동, 이찬 → 이*, 남궁민수 → 남**수
CREATE OR REPLACE FUNCTION public.mask_person_name(p_name text)
RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE
    WHEN v IS NULL OR v = '' THEN ''
    WHEN char_length(v) = 1 THEN '*'
    WHEN char_length(v) = 2 THEN left(v, 1) || '*'
    ELSE left(v, 1) || repeat('*', char_length(v) - 2) || right(v, 1)
  END
  FROM (SELECT regexp_replace(btrim(coalesce(p_name, '')), '\s+', '', 'g') AS v) s
$$;
REVOKE ALL ON FUNCTION public.mask_person_name(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mask_person_name(text) TO service_role;

-- 키오스크 예약 주문 찾기
-- p_query: 연락처 전체(숫자 9~12자리) 또는 4자리(연락처 끝 4자리 또는 카톡 픽업 번호)
-- 범위: 취소·픽업완료가 아니고, 판매일(없으면 주문일, 한국 시간)이 어제~오늘인 주문, 키오스크 현장 주문 제외, 최대 10건
-- 돌려주는 값: 주문번호, 가린 이름, 픽업 번호, 상품(이름·수량·소계), 합계, 결제 상태·수단, 주문 상태, 픽업 시간, 주문 시각
-- 연락처·메모·주문 id는 돌려주지 않습니다. 못 찾은 조회는 기록해서 짧은 시간에 많이 찾으면 막습니다.
CREATE OR REPLACE FUNCTION public.kiosk_lookup_orders(p_query text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_q text := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
  v_today date := (now() AT TIME ZONE 'Asia/Seoul')::date;
  v_key text;
  v_res jsonb;
BEGIN
  IF NOT (length(v_q) = 4 OR length(v_q) BETWEEN 9 AND 12) THEN
    RAISE EXCEPTION 'invalid_query' USING ERRCODE = 'P0001';
  END IF;
  IF v_q ~ '^0+$' THEN
    RETURN '[]'::jsonb; -- 키오스크 현장 주문용 자리값(000-0000-0000)
  END IF;

  v_key := 'kiosk:' || encode(sha256(convert_to(v_q, 'UTF8')), 'hex');
  IF (SELECT count(*) FROM public.order_lookup_attempts a WHERE a.key = v_key AND a.at > now() - interval '15 minutes') >= 10
     OR (SELECT count(*) FROM public.order_lookup_attempts a WHERE a.key LIKE 'kiosk:%' AND a.at > now() - interval '10 minutes') >= 120 THEN
    RAISE EXCEPTION 'too_many_attempts' USING ERRCODE = 'P0001';
  END IF;

  WITH m AS (
    SELECT o.*
    FROM public.orders o
    WHERE o.status NOT IN ('cancelled', 'completed')
      AND coalesce(o.channel, 'web') <> 'kiosk'
      AND o.total_amount > 0
      AND coalesce(o.sale_date, (o.created_at AT TIME ZONE 'Asia/Seoul')::date) BETWEEN v_today - 1 AND v_today
      AND (
        (length(v_q) = 4 AND (o.pickup_code = v_q OR right(regexp_replace(o.customer_phone, '\D', '', 'g'), 4) = v_q))
        OR (length(v_q) >= 9 AND regexp_replace(o.customer_phone, '\D', '', 'g') = v_q)
      )
    ORDER BY o.created_at DESC
    LIMIT 10
  )
  SELECT jsonb_agg(jsonb_build_object(
      'order_number', m.order_number,
      'customer_name_masked', public.mask_person_name(m.customer_name),
      'pickup_code', m.pickup_code,
      'items', coalesce((
        SELECT jsonb_agg(jsonb_build_object('name', i.product_name, 'quantity', i.quantity, 'price', i.price,
                                            'subtotal', i.price * i.quantity) ORDER BY i.created_at)
        FROM public.order_items i WHERE i.order_id = m.id), '[]'::jsonb),
      'total_amount', m.total_amount,
      'payment_status', m.payment_status,
      'payment_method', m.payment_method,
      'status', m.status,
      'pickup_time', m.pickup_time,
      'channel', m.channel,
      'created_at', m.created_at
    ) ORDER BY m.created_at DESC)
  INTO v_res
  FROM m;

  IF v_res IS NULL THEN
    INSERT INTO public.order_lookup_attempts (key) VALUES (v_key);
    DELETE FROM public.order_lookup_attempts WHERE at < now() - interval '1 day';
    RETURN '[]'::jsonb;
  END IF;
  RETURN v_res;
END;
$$;
REVOKE ALL ON FUNCTION public.kiosk_lookup_orders(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.kiosk_lookup_orders(text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
