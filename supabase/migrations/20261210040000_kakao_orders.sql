-- 카카오톡 오픈채팅 주문 → 주문서 (추가만 함 · 기존 동작을 바꾸지 않음 · 잠금(B) 전/후 모두 동작)
-- • 상품/라이브러리 별칭(aliases): "당근", "햇당근" 처럼 손님이 부르는 이름
-- • 주문(orders)에 판매일(sale_date), 픽업 번호(pickup_code, 숫자 4자리), 손님 구분 키(customer_key)
-- • kakao_messages: 받은 채팅 원문 전부(중복 제거), 처리 결과(주문 반영 / 검수 / 무시)
-- • kakao_order_lines: 어떤 채팅이 어떤 주문 상품을 몇 개 바꿨는지 (원문 연결)
-- • kakao_settings: 매니저 닉네임, 받을 방 이름
-- • kakao_apply_order(): 재고·공개 여부를 place_order와 같은 기준으로 검사하며 주문을 만들거나 고침 (service_role 전용)

-- ───────── 별칭 ─────────
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS aliases text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.product_templates ADD COLUMN IF NOT EXISTS aliases text[] NOT NULL DEFAULT '{}';
COMMENT ON COLUMN public.products.aliases IS '카톡 주문에서 이 상품으로 알아들을 다른 이름들';
COMMENT ON COLUMN public.product_templates.aliases IS '카톡 주문 별칭 (상품 올릴 때 그대로 복사)';

-- ───────── 주문 ─────────
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS sale_date date;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS pickup_code text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS customer_key text;
COMMENT ON COLUMN public.orders.sale_date IS '판매일(KST). 카톡 주문은 항상 채움';
COMMENT ON COLUMN public.orders.pickup_code IS '픽업 확인용 숫자 4자리 (카톡 주문)';
COMMENT ON COLUMN public.orders.customer_key IS '카톡 손님 구분 키: "4자리|닉네임" 또는 "|닉네임"(번호 없음)';
-- 한 손님 · 한 판매일에 진행 중인 카톡 주문은 하나
CREATE UNIQUE INDEX IF NOT EXISTS orders_kakao_active_customer
  ON public.orders (sale_date, customer_key)
  WHERE channel = 'kakao' AND status IN ('pending', 'preparing', 'ready');
CREATE INDEX IF NOT EXISTS orders_pickup_code_day ON public.orders (sale_date, pickup_code) WHERE pickup_code IS NOT NULL;

-- ───────── 채팅 원문 ─────────
CREATE TABLE IF NOT EXISTS public.kakao_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dedupe_key text NOT NULL UNIQUE,
  source text NOT NULL DEFAULT 'relay' CHECK (source IN ('relay', 'paste')),
  external_id text,
  room text,
  sender text NOT NULL,
  text text NOT NULL,
  sent_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  sale_date date NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'ordered', 'review', 'ignored', 'not_order')),
  reason text,
  parsed jsonb,
  customer_key text,
  pickup_code text,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kakao_messages_day ON public.kakao_messages (sale_date, sent_at DESC);
CREATE INDEX IF NOT EXISTS kakao_messages_status ON public.kakao_messages (status, sent_at DESC);
CREATE INDEX IF NOT EXISTS kakao_messages_order ON public.kakao_messages (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS kakao_messages_received ON public.kakao_messages (source, received_at DESC);

CREATE TABLE IF NOT EXISTS public.kakao_order_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  message_id uuid REFERENCES public.kakao_messages(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_item_id uuid REFERENCES public.order_items(id) ON DELETE SET NULL,
  product_id uuid,
  product_name text NOT NULL,
  delta integer NOT NULL,
  quantity_after integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS kakao_order_lines_order ON public.kakao_order_lines (order_id);
CREATE INDEX IF NOT EXISTS kakao_order_lines_message ON public.kakao_order_lines (message_id);

CREATE TABLE IF NOT EXISTS public.kakao_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  manager_nicknames text[] NOT NULL DEFAULT '{}',
  room_names text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.kakao_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 새 테이블은 서버(service_role)만 사용
ALTER TABLE public.kakao_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kakao_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kakao_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kakao_messages, public.kakao_order_lines, public.kakao_settings FROM anon, authenticated;
GRANT ALL ON public.kakao_messages, public.kakao_order_lines, public.kakao_settings TO service_role;

-- ───────── 카톡 주문 반영 ─────────
-- p_lines: [{"product_id": "<uuid>", "op": "add"|"sub"|"set"|"remove", "qty": 2}, ...]  또는 [{"op": "remove_all"}]
-- 한 메시지 = 한 트랜잭션: 하나라도 안 되면 아무것도 바뀌지 않음
-- 오류 코드(앞부분): invalid_lines, invalid_quantity, product_unavailable, product_not_published, not_on_sale_today,
--   out_of_stock, not_in_order, order_locked
CREATE OR REPLACE FUNCTION public.kakao_apply_order(
  p_sale_date date,
  p_customer_name text,
  p_customer_key text,
  p_pickup_code text,
  p_message_id uuid,
  p_lines jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_name text := left(btrim(coalesce(p_customer_name, '')), 40);
  v_key text := btrim(coalesce(p_customer_key, ''));
  v_code text := nullif(btrim(coalesce(p_pickup_code, '')), '');
  v_order public.orders%ROWTYPE;
  v_has_order boolean := false;
  v_number text;
  v_line jsonb;
  v_op text;
  v_qty integer;
  v_pid uuid;
  p record;
  v_item public.order_items%ROWTYPE;
  v_cur integer;
  v_new integer;
  v_delta integer;
  v_applied jsonb := '[]'::jsonb;
  v_total bigint;
  v_count integer;
  v_item_id uuid;
BEGIN
  IF p_sale_date IS NULL OR v_key = '' OR v_name = '' THEN RAISE EXCEPTION 'invalid_customer' USING ERRCODE = 'P0001'; END IF;
  IF v_code IS NOT NULL AND v_code !~ '^\d{4}$' THEN RAISE EXCEPTION 'invalid_code' USING ERRCODE = 'P0001'; END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) < 1 OR jsonb_array_length(p_lines) > 30 THEN
    RAISE EXCEPTION 'invalid_lines' USING ERRCODE = 'P0001';
  END IF;

  -- 진행 중인 주문 (같은 손님·같은 판매일) 잠금
  SELECT * INTO v_order FROM public.orders o
   WHERE o.channel = 'kakao' AND o.sale_date = p_sale_date AND o.customer_key = v_key
     AND o.status IN ('pending', 'preparing', 'ready')
   FOR UPDATE;
  v_has_order := FOUND;

  -- 전체 취소
  IF p_lines -> 0 ->> 'op' = 'remove_all' THEN
    IF NOT v_has_order THEN RAISE EXCEPTION 'not_in_order' USING ERRCODE = 'P0001'; END IF;
    FOR v_item IN SELECT * FROM public.order_items i WHERE i.order_id = v_order.id ORDER BY i.product_id FOR UPDATE LOOP
      IF v_item.product_id IS NOT NULL THEN
        UPDATE public.products SET stock = stock + v_item.quantity WHERE id = v_item.product_id;
      END IF;
      INSERT INTO public.kakao_order_lines (message_id, order_id, order_item_id, product_id, product_name, delta, quantity_after)
      VALUES (p_message_id, v_order.id, NULL, v_item.product_id, v_item.product_name, -v_item.quantity, 0);
      v_applied := v_applied || jsonb_build_object('product_id', v_item.product_id, 'name', v_item.product_name, 'delta', -v_item.quantity, 'quantity', 0);
      DELETE FROM public.order_items WHERE id = v_item.id;
    END LOOP;
  ELSE
    -- 상품 잠금 순서 고정(교착 방지): product_id 순, 같은 상품은 메시지 순서대로
    FOR v_line, v_pid IN
      SELECT e, (e->>'product_id')::uuid FROM jsonb_array_elements(p_lines) WITH ORDINALITY AS t(e, n)
      ORDER BY (e->>'product_id'), n
    LOOP
      v_op := v_line->>'op';
      v_qty := coalesce((v_line->>'qty')::integer, 0);
      IF v_pid IS NULL OR v_op NOT IN ('add', 'sub', 'set', 'remove') THEN RAISE EXCEPTION 'invalid_lines' USING ERRCODE = 'P0001'; END IF;
      IF v_op <> 'remove' AND (v_qty < (CASE WHEN v_op = 'set' THEN 0 ELSE 1 END) OR v_qty > 99) THEN
        RAISE EXCEPTION 'invalid_quantity' USING ERRCODE = 'P0001';
      END IF;

      SELECT pr.id, pr.name, pr.price, pr.stock, pr.is_active, pr.sale_date, pr.publish_at
        INTO p FROM public.products pr WHERE pr.id = v_pid FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'product_unavailable: %', v_pid USING ERRCODE = 'P0001'; END IF;

      v_cur := 0;
      v_item := NULL;
      IF v_has_order THEN
        SELECT * INTO v_item FROM public.order_items i WHERE i.order_id = v_order.id AND i.product_id = v_pid LIMIT 1 FOR UPDATE;
        IF FOUND THEN v_cur := v_item.quantity; END IF;
      END IF;

      v_new := CASE v_op WHEN 'add' THEN v_cur + v_qty WHEN 'sub' THEN greatest(v_cur - v_qty, 0) WHEN 'set' THEN v_qty ELSE 0 END;
      IF v_op IN ('sub', 'remove') AND v_cur = 0 THEN RAISE EXCEPTION 'not_in_order: %', p.name USING ERRCODE = 'P0001'; END IF;
      IF v_new > 99 THEN RAISE EXCEPTION 'invalid_quantity' USING ERRCODE = 'P0001'; END IF;
      v_delta := v_new - v_cur;

      IF v_delta > 0 THEN
        -- 늘릴 때만 place_order와 같은 검사
        IF NOT p.is_active THEN RAISE EXCEPTION 'product_unavailable: %', p.name USING ERRCODE = 'P0001'; END IF;
        IF p.publish_at IS NOT NULL AND p.publish_at > now() THEN RAISE EXCEPTION 'product_not_published: %', p.name USING ERRCODE = 'P0001'; END IF;
        IF p.sale_date IS DISTINCT FROM p_sale_date THEN RAISE EXCEPTION 'not_on_sale_today: %', p.name USING ERRCODE = 'P0001'; END IF;
        IF p.stock < v_delta THEN RAISE EXCEPTION 'out_of_stock: % (남은 수량 %)', p.name, p.stock USING ERRCODE = 'P0001'; END IF;

        IF NOT v_has_order THEN
          LOOP
            v_number := 'KKO-' || lpad((floor(random() * 100000000))::bigint::text, 8, '0');
            EXIT WHEN NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.order_number = v_number);
          END LOOP;
          INSERT INTO public.orders (customer_name, customer_phone, total_amount, status, order_number, channel, sale_date, pickup_code, customer_key, memo)
          VALUES (v_name, '', 0, 'pending', v_number, 'kakao', p_sale_date, v_code, v_key, NULL)
          RETURNING * INTO v_order;
          v_has_order := true;
        END IF;
      END IF;

      IF v_delta <> 0 THEN
        IF v_item.id IS NULL THEN
          INSERT INTO public.order_items (order_id, product_id, product_name, quantity, price)
          VALUES (v_order.id, p.id, p.name, v_new, p.price) RETURNING id INTO v_item_id;
        ELSIF v_new = 0 THEN
          DELETE FROM public.order_items WHERE id = v_item.id;
          v_item_id := NULL;
        ELSE
          UPDATE public.order_items SET quantity = v_new WHERE id = v_item.id;
          v_item_id := v_item.id;
        END IF;
        UPDATE public.products SET stock = stock - v_delta WHERE id = p.id;
        INSERT INTO public.kakao_order_lines (message_id, order_id, order_item_id, product_id, product_name, delta, quantity_after)
        VALUES (p_message_id, v_order.id, v_item_id, p.id, p.name, v_delta, v_new);
      END IF;
      v_applied := v_applied || jsonb_build_object('product_id', p.id, 'name', p.name, 'delta', v_delta, 'quantity', v_new);
    END LOOP;
  END IF;

  IF NOT v_has_order THEN RAISE EXCEPTION 'not_in_order' USING ERRCODE = 'P0001'; END IF;

  SELECT coalesce(sum(i.quantity::bigint * i.price), 0), count(*) INTO v_total, v_count
    FROM public.order_items i WHERE i.order_id = v_order.id;
  UPDATE public.orders o SET
      total_amount = v_total,
      status = CASE WHEN v_count = 0 THEN 'cancelled' ELSE o.status END,
      customer_name = v_name,
      pickup_code = coalesce(o.pickup_code, v_code),
      updated_at = now()
    WHERE o.id = v_order.id
    RETURNING * INTO v_order;

  RETURN jsonb_build_object(
    'order_id', v_order.id, 'order_number', v_order.order_number, 'status', v_order.status,
    'total_amount', v_order.total_amount, 'pickup_code', v_order.pickup_code, 'applied', v_applied,
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.product_name, 'quantity', i.quantity, 'price', i.price) ORDER BY i.created_at)
                       FROM public.order_items i WHERE i.order_id = v_order.id), '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.kakao_apply_order(date, text, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kakao_apply_order(date, text, text, text, uuid, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
