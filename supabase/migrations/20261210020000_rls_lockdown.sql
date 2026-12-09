-- 보안 강화 2단계: anon(브라우저·키오스크 공개 키) 잠그기
-- ⚠️ 새 관리자(서버 + service_role)가 배포된 뒤에 적용하세요. 이전 관리자 화면(anon으로 쓰기)은 이 마이그레이션 후 동작하지 않습니다.
-- 적용 후 anon이 할 수 있는 일:
--   • public_products(), public_products_by_ids() 로 공개된 상품 읽기 (매입가 없음)
--   • place_order() 로 주문 만들기 (가격·재고·공개 여부는 DB가 검사)
--   • order_receipt(주문 id), lookup_order(주문번호, 연락처) 로 자기 주문 보기
--   • 상품 사진(product-images) 공개 읽기
-- 그 외 테이블 직접 읽기/쓰기/수정/삭제, 사진 업로드/삭제, 매출 함수 호출은 모두 불가.
-- 여러 번 실행해도 안전합니다.

-- ───────── 주문 ─────────
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS allow_all_insert_orders ON public.orders;
DROP POLICY IF EXISTS allow_all_insert_order_items ON public.order_items;
REVOKE ALL ON public.orders, public.order_items FROM anon, authenticated;

-- ───────── 상품 ─────────
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable delete for products" ON public.products;
DROP POLICY IF EXISTS "Enable insert for products" ON public.products;
DROP POLICY IF EXISTS "Enable update for products" ON public.products;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.products;
REVOKE ALL ON public.products FROM anon, authenticated;

-- ───────── 상품 라이브러리 ─────────
ALTER TABLE public.product_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS product_templates_select ON public.product_templates;
DROP POLICY IF EXISTS product_templates_insert ON public.product_templates;
DROP POLICY IF EXISTS product_templates_update ON public.product_templates;
DROP POLICY IF EXISTS product_templates_delete ON public.product_templates;
REVOKE ALL ON public.product_templates FROM anon, authenticated;

-- ───────── 관리자 전용 함수 ─────────
REVOKE ALL ON FUNCTION public.sales_daily(date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sales_missing_cost(date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_product_cost_to_orders(uuid, integer, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_daily(date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.sales_missing_cost(date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_product_cost_to_orders(uuid, integer, text, boolean) TO service_role;

-- 이전 고객 화면용 함수: 공개 여부만 알려 주므로 남겨 두되, 정해진 역할만
-- 테이블 직접 조회가 막혀도 동작하도록 정의자 권한으로 (공개 전 상품 id만 돌려줘서 노출 위험 없음)
ALTER FUNCTION public.unpublished_product_ids(uuid[]) SECURITY DEFINER SET search_path = '';
REVOKE ALL ON FUNCTION public.unpublished_product_ids(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unpublished_product_ids(uuid[]) TO anon, authenticated, service_role;

-- Supabase가 만든 이벤트 트리거용 SECURITY DEFINER 함수: 사용자가 직접 호출할 이유 없음
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'rls_auto_enable' AND pronamespace = 'public'::regnamespace) THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
  END IF;
END $$;

-- ───────── 사진 저장소 ─────────
-- 공개 읽기는 유지, anon 업로드는 금지 (관리자는 서버에서 service_role로 업로드)
DROP POLICY IF EXISTS "Public upload product images" ON storage.objects;

NOTIFY pgrst, 'reload schema';
