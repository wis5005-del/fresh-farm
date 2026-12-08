-- 매입가(cost_price) · 과세/면세(tax_type) · 매출/이익 집계
-- 여러 번 실행해도 안전합니다. 기존 코드(주문 경로, 키오스크 포함)는 수정 없이 계속 동작합니다.
--
-- ▸ cost_price : 상품 1개당 매입가(원). NULL = 아직 입력 안 함(이익 계산에서 0원으로 보고 화면에 경고)
-- ▸ tax_type   : 'taxable'(과세) | 'exempt'(면세). 기본값은 'taxable'(과세).
--     과세를 기본으로 한 이유: 면세로 잘못 두면 부가세를 적게 보게 되지만,
--     과세로 잘못 두면 오히려 많게 보여서 더 안전합니다. 가공하지 않은 농·수·축산물은
--     면세이므로 관리자 화면에서 상품마다 면세로 바꿔 주세요.
-- ▸ order_items.cost_price / tax_type : 주문이 들어온 순간의 값을 복사(스냅샷)합니다.
--     이후 상품의 매입가나 과세 구분을 바꿔도 지난 주문의 이익은 변하지 않습니다.

-- ───────── 컬럼 ─────────
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS cost_price integer CHECK (cost_price IS NULL OR cost_price >= 0),
  ADD COLUMN IF NOT EXISTS tax_type text NOT NULL DEFAULT 'taxable' CHECK (tax_type IN ('taxable', 'exempt'));

ALTER TABLE public.product_templates
  ADD COLUMN IF NOT EXISTS cost_price integer CHECK (cost_price IS NULL OR cost_price >= 0),
  ADD COLUMN IF NOT EXISTS tax_type text NOT NULL DEFAULT 'taxable' CHECK (tax_type IN ('taxable', 'exempt'));

-- order_items: 기본값 없이 NOT NULL. 트리거가 항상 채웁니다(상품 값 → 없으면 'taxable').
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS cost_price integer CHECK (cost_price IS NULL OR cost_price >= 0),
  ADD COLUMN IF NOT EXISTS tax_type text CHECK (tax_type IN ('taxable', 'exempt'));

COMMENT ON COLUMN public.products.cost_price IS '상품 1개당 매입가(원). NULL=미입력';
COMMENT ON COLUMN public.products.tax_type IS 'taxable=과세(기본), exempt=면세';
COMMENT ON COLUMN public.product_templates.cost_price IS '기본 매입가(원). 상품 올릴 때 판매 상품으로 복사';
COMMENT ON COLUMN public.product_templates.tax_type IS 'taxable=과세(기본), exempt=면세';
COMMENT ON COLUMN public.order_items.cost_price IS '주문 시점의 상품 매입가 스냅샷(원). NULL=당시 미입력';
COMMENT ON COLUMN public.order_items.tax_type IS '주문 시점의 과세 구분 스냅샷';

-- ───────── 기존 주문 항목 백필 ─────────
-- 과세 구분은 현재 상품 값(기본 과세)으로, 매입가는 알 수 없으므로 NULL 그대로 둡니다(지어내지 않음).
UPDATE public.order_items oi
SET tax_type = COALESCE(p.tax_type, 'taxable')
FROM public.products p
WHERE oi.product_id = p.id AND oi.tax_type IS NULL;

UPDATE public.order_items SET tax_type = 'taxable' WHERE tax_type IS NULL;

ALTER TABLE public.order_items ALTER COLUMN tax_type SET NOT NULL;

-- ───────── 주문 항목 생성 시 스냅샷 ─────────
-- 값을 직접 넣어 보낸 경우(예: 키오스크)는 그 값을 그대로 쓰고, 비어 있으면 상품의 현재 값을 복사합니다.
CREATE OR REPLACE FUNCTION public.snapshot_order_item_cost()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  p_cost integer;
  p_tax text;
BEGIN
  IF NEW.product_id IS NOT NULL THEN
    SELECT p.cost_price, p.tax_type INTO p_cost, p_tax FROM public.products p WHERE p.id = NEW.product_id;
  END IF;
  NEW.cost_price := COALESCE(NEW.cost_price, p_cost);
  NEW.tax_type := COALESCE(NEW.tax_type, p_tax, 'taxable');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS snapshot_order_item_cost ON public.order_items;
CREATE TRIGGER snapshot_order_item_cost
  BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.snapshot_order_item_cost();

-- ───────── 집계 (한국 시간 날짜 기준, 취소 주문 제외) ─────────
-- 매출 = Σ 가격×수량, 매입금 = Σ 스냅샷 매입가×수량(NULL은 0원), 미입력 줄 수 = 매입가 NULL인 주문 항목 수
CREATE OR REPLACE FUNCTION public.sales_daily(p_from date, p_to date)
RETURNS TABLE (
  day date,
  orders integer,
  sales bigint,
  taxable_sales bigint,
  exempt_sales bigint,
  cost bigint,
  missing_lines integer
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    (o.created_at AT TIME ZONE 'Asia/Seoul')::date AS day,
    COUNT(DISTINCT o.id)::integer AS orders,
    COALESCE(SUM(oi.price::bigint * oi.quantity), 0)::bigint AS sales,
    COALESCE(SUM(oi.price::bigint * oi.quantity) FILTER (WHERE oi.tax_type = 'taxable'), 0)::bigint AS taxable_sales,
    COALESCE(SUM(oi.price::bigint * oi.quantity) FILTER (WHERE oi.tax_type = 'exempt'), 0)::bigint AS exempt_sales,
    COALESCE(SUM(COALESCE(oi.cost_price, 0)::bigint * oi.quantity), 0)::bigint AS cost,
    (COUNT(*) FILTER (WHERE oi.cost_price IS NULL))::integer AS missing_lines
  FROM public.orders o
  JOIN public.order_items oi ON oi.order_id = o.id
  WHERE o.status <> 'cancelled'
    AND (o.created_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN p_from AND p_to
  GROUP BY 1
  ORDER BY 1
$$;

-- 매입가가 비어 있는 상품 목록(기간 내 판매분)
CREATE OR REPLACE FUNCTION public.sales_missing_cost(p_from date, p_to date)
RETURNS TABLE (product_id uuid, product_name text, qty bigint)
LANGUAGE sql
STABLE
AS $$
  SELECT oi.product_id, oi.product_name, SUM(oi.quantity)::bigint AS qty
  FROM public.orders o
  JOIN public.order_items oi ON oi.order_id = o.id
  WHERE o.status <> 'cancelled'
    AND oi.cost_price IS NULL
    AND (o.created_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN p_from AND p_to
  GROUP BY oi.product_id, oi.product_name
  ORDER BY qty DESC, oi.product_name
$$;

-- 이미 받은 주문에 매입가/과세 구분을 반영(관리자가 "지난 주문에도 적용"을 고른 경우).
--   p_only_missing = true  : 매입가가 비어 있던 항목만 채움(스냅샷 보존)
--   p_only_missing = false : 이 상품의 모든 주문 항목을 덮어씀
CREATE OR REPLACE FUNCTION public.apply_product_cost_to_orders(
  p_product_id uuid,
  p_cost_price integer,
  p_tax_type text,
  p_only_missing boolean DEFAULT true
)
RETURNS integer
LANGUAGE plpgsql
AS $$
DECLARE
  n integer;
BEGIN
  IF p_tax_type IS NOT NULL AND p_tax_type NOT IN ('taxable', 'exempt') THEN
    RAISE EXCEPTION 'invalid tax_type';
  END IF;
  UPDATE public.order_items oi
  SET cost_price = CASE WHEN p_only_missing THEN COALESCE(oi.cost_price, p_cost_price) ELSE p_cost_price END,
      tax_type = CASE WHEN p_only_missing THEN oi.tax_type ELSE COALESCE(p_tax_type, oi.tax_type) END
  WHERE oi.product_id = p_product_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

GRANT EXECUTE ON FUNCTION public.sales_daily(date, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_missing_cost(date, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_product_cost_to_orders(uuid, integer, text, boolean) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
