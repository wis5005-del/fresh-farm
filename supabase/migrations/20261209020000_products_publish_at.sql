-- 상품 공개 시간 예약 (publish_at)
-- NULL = 등록 즉시 공개. 값이 있으면 그 시각(서버 시간) 이후에 고객 화면에 노출됩니다.
-- Supabase SQL Editor에서 전체 실행하세요. 여러 번 실행해도 안전합니다.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS publish_at timestamptz;

COMMENT ON COLUMN public.products.publish_at IS
  '공개 시각. NULL이면 즉시 공개, 값이 있고 now() 이전이면 공개. 고객 화면은 요청 시점마다 now()로 판단';

-- 고객 화면용 상품 목록
-- 활성(is_active) + 판매일이 오늘(한국 시간) + 공개 시각이 없거나 이미 지난 상품만.
-- 날짜와 시각 판단을 DB 시계로 해서, 기기 시계·시간대와 무관하고 재배포 없이 예약 시각에 자동 노출됩니다.
CREATE OR REPLACE FUNCTION public.public_products(p_date date DEFAULT NULL)
RETURNS SETOF public.products
LANGUAGE sql
STABLE
AS $$
  SELECT p.*
  FROM public.products p
  WHERE p.is_active
    AND p.sale_date = COALESCE(p_date, (now() AT TIME ZONE 'Asia/Seoul')::date)
    AND (p.publish_at IS NULL OR p.publish_at <= now())
  ORDER BY p.sort_order ASC NULLS LAST, p.created_at ASC
$$;

-- 주문 전 확인용: 아직 공개되지 않은 상품 id만 돌려줍니다.
CREATE OR REPLACE FUNCTION public.unpublished_product_ids(p_ids uuid[])
RETURNS SETOF uuid
LANGUAGE sql
STABLE
AS $$
  SELECT p.id FROM public.products p
  WHERE p.id = ANY(p_ids) AND p.publish_at IS NOT NULL AND p.publish_at > now()
$$;

GRANT EXECUTE ON FUNCTION public.public_products(date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unpublished_product_ids(uuid[]) TO anon, authenticated;

-- 마지막 방어선: 공개 전 상품은 API를 직접 호출해도 주문 항목으로 넣을 수 없습니다.
CREATE OR REPLACE FUNCTION public.block_unpublished_order_items()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.product_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = NEW.product_id AND p.publish_at IS NOT NULL AND p.publish_at > now()
  ) THEN
    RAISE EXCEPTION 'product_not_published' USING ERRCODE = 'P0001', HINT = '아직 공개되지 않은 상품입니다';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS block_unpublished_order_items ON public.order_items;
CREATE TRIGGER block_unpublished_order_items
  BEFORE INSERT ON public.order_items
  FOR EACH ROW EXECUTE FUNCTION public.block_unpublished_order_items();

NOTIFY pgrst, 'reload schema';
