-- 마이그레이션 B(20261210060000_rls_lockdown.sql) 되돌리기: 잠금 직전(2026-12-10) 상태로 복원합니다.
-- ⚠️ 이 파일을 실행하면 anon 이 다시 orders·order_items·products·product_templates 를 직접 읽고 쓰게 됩니다 (보안 약화).
--    새 서버 관리자(service_role)는 계속 동작합니다. 긴급할 때만 사용하세요. 여러 번 실행해도 안전합니다.
-- 복원하지 않는 것: reviews, kakao_*, admin_login_attempts, order_lookup_attempts 는 B 이전에도 anon 권한이 없었으므로 그대로 잠겨 있습니다.

-- 1) 테이블: 잠금 전 권한·정책 복원
GRANT ALL ON public.orders, public.order_items, public.products, public.product_templates TO anon, authenticated;
ALTER TABLE public.orders DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_templates ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS allow_all_insert_orders ON public.orders;
DROP POLICY IF EXISTS allow_all_insert_order_items ON public.order_items;
CREATE POLICY allow_all_insert_orders ON public.orders FOR INSERT WITH CHECK (true);
CREATE POLICY allow_all_insert_order_items ON public.order_items FOR INSERT WITH CHECK (true);
DROP POLICY IF EXISTS "Enable delete for products" ON public.products;
DROP POLICY IF EXISTS "Enable insert for products" ON public.products;
DROP POLICY IF EXISTS "Enable update for products" ON public.products;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.products;
CREATE POLICY "Enable delete for products" ON public.products FOR DELETE USING (true);
CREATE POLICY "Enable insert for products" ON public.products FOR INSERT WITH CHECK (true);
CREATE POLICY "Enable read access for all users" ON public.products FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Enable update for products" ON public.products FOR UPDATE USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS product_templates_select ON public.product_templates;
DROP POLICY IF EXISTS product_templates_insert ON public.product_templates;
DROP POLICY IF EXISTS product_templates_update ON public.product_templates;
DROP POLICY IF EXISTS product_templates_delete ON public.product_templates;
CREATE POLICY product_templates_select ON public.product_templates FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY product_templates_insert ON public.product_templates FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY product_templates_update ON public.product_templates FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY product_templates_delete ON public.product_templates FOR DELETE TO anon, authenticated USING (true);

-- 2) 함수: 잠금 전에는 아래 함수들이 anon 에게도 열려 있었습니다
GRANT EXECUTE ON FUNCTION public.apply_product_cost_to_orders(uuid, integer, text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_daily(date, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sales_missing_cost(date, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.unpublished_product_ids(uuid[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.block_unpublished_order_items() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.product_templates_touch_updated_at() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.snapshot_order_item_cost() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_updated_at() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO anon, authenticated, service_role;
-- (손님용 RPC 는 B 가 이미 열어 둔 그대로 두면 됩니다. place_order 도 그대로)
-- unpublished_product_ids 는 B 이전에 SECURITY INVOKER 였지만 SECURITY DEFINER 인 채로 두어도 동작에 문제 없습니다.

-- 3) 기본 권한 되돌리기 (Supabase 기본값)
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated;
ALTER DEFAULT PRIVILEGES GRANT EXECUTE ON FUNCTIONS TO PUBLIC;

-- 4) 사진 업로드 정책 복원
DROP POLICY IF EXISTS "Public upload product images" ON storage.objects;
CREATE POLICY "Public upload product images" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'product-images');

NOTIFY pgrst, 'reload schema';
