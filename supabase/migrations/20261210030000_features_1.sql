-- 기능 1차: 상품 상세 정보, 오픈 예정 상품, 고객 후기, 주문 조회(전화번호)·고객 직접 취소
-- 추가만 하는 마이그레이션입니다. 보안 2단계(RLS 잠금) 전·후 모두에서 동작하도록
-- 손님 쪽은 전부 SECURITY DEFINER 함수로만 접근하고, 새 테이블은 처음부터 anon 접근을 막습니다.

-- ───────── 상품 상세 정보 (상품 라이브러리에 한 번 입력 → 매일 상품으로 이어짐) ─────────
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS storage_type text,
  ADD COLUMN IF NOT EXISTS storage_note text,
  ADD COLUMN IF NOT EXISTS origin text,
  ADD COLUMN IF NOT EXISTS origin_note text,
  ADD COLUMN IF NOT EXISTS weight text,
  ADD COLUMN IF NOT EXISTS composition text,
  ADD COLUMN IF NOT EXISTS shelf_life_days integer,
  ADD COLUMN IF NOT EXISTS expiry_note text,
  ADD COLUMN IF NOT EXISTS today_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.product_templates
  ADD COLUMN IF NOT EXISTS storage_type text,
  ADD COLUMN IF NOT EXISTS storage_note text,
  ADD COLUMN IF NOT EXISTS origin text,
  ADD COLUMN IF NOT EXISTS origin_note text,
  ADD COLUMN IF NOT EXISTS weight text,
  ADD COLUMN IF NOT EXISTS composition text,
  ADD COLUMN IF NOT EXISTS shelf_life_days integer,
  ADD COLUMN IF NOT EXISTS expiry_note text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_storage_type_check') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_storage_type_check CHECK (storage_type IS NULL OR storage_type IN ('cold', 'frozen', 'room'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_templates_storage_type_check') THEN
    ALTER TABLE public.product_templates ADD CONSTRAINT product_templates_storage_type_check CHECK (storage_type IS NULL OR storage_type IN ('cold', 'frozen', 'room'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_shelf_life_check') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_shelf_life_check CHECK (shelf_life_days IS NULL OR shelf_life_days BETWEEN 0 AND 3650);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_templates_shelf_life_check') THEN
    ALTER TABLE public.product_templates ADD CONSTRAINT product_templates_shelf_life_check CHECK (shelf_life_days IS NULL OR shelf_life_days BETWEEN 0 AND 3650);
  END IF;
END $$;

COMMENT ON COLUMN public.products.storage_type IS '보관: cold(냉장) | frozen(냉동) | room(실온)';
COMMENT ON COLUMN public.products.shelf_life_days IS '소비기한: 판매일로부터 N일 (화면에 날짜로 계산해 표시)';
COMMENT ON COLUMN public.products.today_only IS '"오늘만" 배지';

-- ───────── 고객 후기 ─────────
CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  image_url text,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 1000),
  author_name text NOT NULL DEFAULT '고객' CHECK (length(author_name) BETWEEN 1 AND 30),
  source text NOT NULL DEFAULT '카카오톡 후기',
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text,
  is_visible boolean NOT NULL DEFAULT true,
  sort_order integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reviews_visible_created ON public.reviews (is_visible, created_at DESC);
CREATE INDEX IF NOT EXISTS reviews_product_name ON public.reviews (lower(btrim(product_name)));
CREATE INDEX IF NOT EXISTS reviews_product_id ON public.reviews (product_id);
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reviews FROM anon, authenticated;
GRANT ALL ON public.reviews TO service_role;
DROP TRIGGER IF EXISTS reviews_touch_updated_at ON public.reviews;
CREATE TRIGGER reviews_touch_updated_at BEFORE UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 상품별 공개 후기 수 (같은 상품 id이거나 같은 상품명)
CREATE OR REPLACE FUNCTION public.product_review_count(p_id uuid, p_name text)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT count(*)::integer FROM public.reviews r
  WHERE r.is_visible
    AND (r.product_id = p_id OR (r.product_name IS NOT NULL AND lower(btrim(r.product_name)) = lower(btrim(p_name))))
$$;
REVOKE ALL ON FUNCTION public.product_review_count(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.product_review_count(uuid, text) TO service_role;

-- ───────── 공개 상품 (상세 정보·후기 수 추가, 매입가는 여전히 없음) ─────────
DROP FUNCTION IF EXISTS public.public_products(date);
CREATE FUNCTION public.public_products(p_date date DEFAULT NULL)
RETURNS TABLE (
  id uuid, name text, description text, price integer, stock integer, image_url text,
  is_active boolean, sale_date date, publish_at timestamptz, sort_order integer,
  tax_type text, barcode text, created_at timestamptz,
  storage_type text, storage_note text, origin text, origin_note text, weight text, composition text,
  shelf_life_days integer, expiry_note text, today_only boolean, review_count integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.id, p.name, p.description, p.price, p.stock, p.image_url, p.is_active, p.sale_date,
         p.publish_at, p.sort_order, p.tax_type, p.barcode, p.created_at,
         p.storage_type, p.storage_note, p.origin, p.origin_note, p.weight, p.composition,
         p.shelf_life_days, p.expiry_note, p.today_only, public.product_review_count(p.id, p.name)
  FROM public.products p
  WHERE p.is_active
    AND p.sale_date = COALESCE(p_date, (now() AT TIME ZONE 'Asia/Seoul')::date)
    AND (p.publish_at IS NULL OR p.publish_at <= now())
  ORDER BY p.sort_order ASC NULLS LAST, p.created_at ASC
$$;

DROP FUNCTION IF EXISTS public.public_products_by_ids(uuid[]);
CREATE FUNCTION public.public_products_by_ids(p_ids uuid[])
RETURNS TABLE (
  id uuid, name text, description text, price integer, stock integer, image_url text,
  is_active boolean, sale_date date, publish_at timestamptz, sort_order integer,
  tax_type text, barcode text, created_at timestamptz,
  storage_type text, storage_note text, origin text, origin_note text, weight text, composition text,
  shelf_life_days integer, expiry_note text, today_only boolean, review_count integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.id, p.name, p.description, p.price, p.stock, p.image_url, p.is_active, p.sale_date,
         p.publish_at, p.sort_order, p.tax_type, p.barcode, p.created_at,
         p.storage_type, p.storage_note, p.origin, p.origin_note, p.weight, p.composition,
         p.shelf_life_days, p.expiry_note, p.today_only, public.product_review_count(p.id, p.name)
  FROM public.products p
  WHERE p.id = ANY(p_ids)
    AND p.is_active
    AND (p.publish_at IS NULL OR p.publish_at <= now())
$$;

-- 오픈 예정 상품: 오늘 예약 공개 전이거나, 앞으로 7일 안의 판매일. 주문은 불가(place_order가 거부).
CREATE OR REPLACE FUNCTION public.public_upcoming_products()
RETURNS TABLE (
  id uuid, name text, price integer, image_url text, sale_date date, opens_at timestamptz,
  storage_type text, today_only boolean, review_count integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH t AS (SELECT (now() AT TIME ZONE 'Asia/Seoul')::date AS today)
  SELECT p.id, p.name, p.price, p.image_url, p.sale_date,
         greatest(coalesce(p.publish_at, (p.sale_date::timestamp AT TIME ZONE 'Asia/Seoul')),
                  (p.sale_date::timestamp AT TIME ZONE 'Asia/Seoul')) AS opens_at,
         p.storage_type, p.today_only, public.product_review_count(p.id, p.name)
  FROM public.products p, t
  WHERE p.is_active
    AND p.sale_date BETWEEN t.today AND t.today + 7
    AND (p.sale_date > t.today OR (p.publish_at IS NOT NULL AND p.publish_at > now()))
  ORDER BY 6 ASC, p.sort_order ASC NULLS LAST, p.created_at ASC
  LIMIT 30
$$;

-- ───────── 공개 후기 ─────────
CREATE OR REPLACE FUNCTION public.public_reviews(p_product text DEFAULT NULL, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
RETURNS TABLE (id uuid, image_url text, body text, author_name text, source text, product_name text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT r.id, r.image_url, r.body, r.author_name, r.source, r.product_name, r.created_at
  FROM public.reviews r
  WHERE r.is_visible
    AND (p_product IS NULL OR btrim(p_product) = '' OR lower(btrim(r.product_name)) = lower(btrim(p_product)))
  ORDER BY r.sort_order ASC NULLS LAST, r.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 30), 1), 100) OFFSET greatest(coalesce(p_offset, 0), 0)
$$;

-- 후기 수 합계와 상품별 개수 (후기 전체 화면의 필터 칩)
CREATE OR REPLACE FUNCTION public.public_review_summary()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM public.reviews WHERE is_visible),
    'products', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', name, 'count', n) ORDER BY n DESC, name)
      FROM (SELECT min(btrim(product_name)) AS name, count(*) AS n FROM public.reviews
            WHERE is_visible AND product_name IS NOT NULL AND btrim(product_name) <> ''
            GROUP BY lower(btrim(product_name))) s), '[]'::jsonb))
$$;

-- ───────── 주문 조회 ─────────
-- 전화번호 조회는 "주문자 이름"을 함께 받아야 하고, 같은 번호로 15분에 10번 틀리면 잠깁니다(번호 대입 방지).
CREATE TABLE IF NOT EXISTS public.order_lookup_attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_lookup_attempts_key_at ON public.order_lookup_attempts (key, at DESC);
ALTER TABLE public.order_lookup_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_lookup_attempts FROM anon, authenticated;
GRANT ALL ON public.order_lookup_attempts TO service_role;

-- 주문 한 건을 손님용 JSON으로 (항목 사진 포함, 매입가 없음)
CREATE OR REPLACE FUNCTION public.order_public_json(p_order_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name,
    'customer_phone', regexp_replace(o.customer_phone, '.(?=.{4})', '*', 'g'),
    'pickup_time', o.pickup_time, 'status', o.status, 'total_amount', o.total_amount, 'created_at', o.created_at,
    'order_items', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', i.id, 'product_name', i.product_name, 'quantity', i.quantity,
                                          'price', i.price, 'image_url', pr.image_url) ORDER BY i.created_at)
      FROM public.order_items i LEFT JOIN public.products pr ON pr.id = i.product_id
      WHERE i.order_id = o.id), '[]'::jsonb))
  FROM public.orders o WHERE o.id = p_order_id
$$;
REVOKE ALL ON FUNCTION public.order_public_json(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.order_public_json(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.lookup_order(p_order_number text, p_phone text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.order_public_json(o.id)
  FROM public.orders o
  WHERE upper(btrim(o.order_number)) = upper(btrim(p_order_number))
    AND length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 9
    AND regexp_replace(o.customer_phone, '\D', '', 'g') = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.lookup_orders_by_phone(p_phone text, p_name text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_name text := lower(regexp_replace(coalesce(p_name, ''), '\s', '', 'g'));
  v_key text;
  v_res jsonb;
BEGIN
  IF length(v_digits) < 9 OR length(v_digits) > 12 THEN RAISE EXCEPTION 'invalid_phone' USING ERRCODE = 'P0001'; END IF;
  IF length(v_name) < 1 OR length(v_name) > 40 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE = 'P0001'; END IF;
  v_key := encode(sha256(convert_to('phone:' || v_digits, 'UTF8')), 'hex');

  IF (SELECT count(*) FROM public.order_lookup_attempts a WHERE a.key = v_key AND a.at > now() - interval '15 minutes') >= 10
     OR (SELECT count(*) FROM public.order_lookup_attempts a WHERE a.at > now() - interval '10 minutes') >= 300 THEN
    RAISE EXCEPTION 'too_many_attempts' USING ERRCODE = 'P0001';
  END IF;

  SELECT jsonb_agg(public.order_public_json(o.id) ORDER BY o.created_at DESC) INTO v_res
  FROM public.orders o
  WHERE regexp_replace(o.customer_phone, '\D', '', 'g') = v_digits
    AND lower(regexp_replace(o.customer_name, '\s', '', 'g')) = v_name
    AND o.created_at > now() - interval '60 days';

  IF v_res IS NULL THEN
    INSERT INTO public.order_lookup_attempts (key) VALUES (v_key);
    DELETE FROM public.order_lookup_attempts WHERE at < now() - interval '1 day';
    RETURN '[]'::jsonb;
  END IF;
  RETURN v_res;
END;
$$;

-- 고객 직접 취소: 주문번호 + 연락처가 맞고, 아직 '접수'(pending)일 때만. 재고를 되돌립니다.
-- 주문 행을 FOR UPDATE로 잠가서 관리자 상태 변경·중복 취소와 동시에 일어나도 한 번만 처리됩니다.
CREATE OR REPLACE FUNCTION public.cancel_order(p_order_number text, p_phone text)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_order public.orders%ROWTYPE;
  r record;
BEGIN
  IF length(v_digits) < 9 THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v_order FROM public.orders o
  WHERE upper(btrim(o.order_number)) = upper(btrim(coalesce(p_order_number, '')))
    AND regexp_replace(o.customer_phone, '\D', '', 'g') = v_digits
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0001'; END IF;
  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'not_cancellable: %', v_order.status USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.orders SET status = 'cancelled', updated_at = now() WHERE id = v_order.id;
  -- 재고 복구 (상품 잠금 순서를 place_order와 같게: id 순)
  FOR r IN
    SELECT i.product_id, sum(i.quantity)::integer AS qty FROM public.order_items i
    WHERE i.order_id = v_order.id AND i.product_id IS NOT NULL
    GROUP BY i.product_id ORDER BY i.product_id
  LOOP
    UPDATE public.products SET stock = stock + r.qty WHERE id = r.product_id;
  END LOOP;
  RETURN public.order_public_json(v_order.id);
END;
$$;

REVOKE ALL ON FUNCTION public.public_products(date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_products_by_ids(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_upcoming_products() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_reviews(text, integer, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.public_review_summary() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lookup_order(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lookup_orders_by_phone(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_order(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_products(date) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_products_by_ids(uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_upcoming_products() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_reviews(text, integer, integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.public_review_summary() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lookup_order(text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lookup_orders_by_phone(text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_order(text, text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
