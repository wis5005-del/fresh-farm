-- 보안 강화 2단계: anon / authenticated(브라우저·키오스크 공개 키) 잠그기  (B, 현재 스키마 기준 v2)
-- ⚠️ 새 관리자(서버 + service_role)·place_order 멱등키 마이그레이션(20261210050000)이 배포된 뒤에 적용하세요.
--
-- 적용 후 anon / authenticated 가 할 수 있는 일 (SECURITY DEFINER 함수만):
--   public_products(date), public_products_by_ids(uuid[])          공개된 상품 읽기 (매입가 없음, 키오스크 바코드 조회 포함)
--   public_upcoming_products()                                      오픈 예정 카드
--   place_order(..., p_idempotency_key)                             주문 만들기 (가격·재고·공개 여부는 DB가 검사, 키오스크 p_channel='kiosk' 포함)
--   order_receipt(uuid), lookup_order(text,text),
--   lookup_orders_by_phone(text,text), cancel_order(text,text)      자기 주문 보기·취소 (연락처 확인, 시도 횟수 제한)
--   public_reviews(text,int,int), public_review_summary()           공개 후기
--   상품 사진(product-images) 공개 읽기
-- 그 외에는 모두 불가: 모든 테이블 직접 읽기/쓰기, 사진 업로드/삭제, 매출·원가·카톡·내부 함수 호출.
-- 여러 번 실행해도 안전합니다. 마지막의 검증 블록이 하나라도 어긋나면 전체가 취소(롤백)됩니다.
-- 되돌리기: supabase/rollback/20261210060000_rls_lockdown_rollback.sql

-- ───────── 1) 모든 테이블: RLS 켜고, 공개 정책을 걷어내고, anon/authenticated 권한 회수 ─────────
DROP POLICY IF EXISTS allow_all_insert_orders ON public.orders;
DROP POLICY IF EXISTS allow_all_insert_order_items ON public.order_items;
DROP POLICY IF EXISTS "Enable delete for products" ON public.products;
DROP POLICY IF EXISTS "Enable insert for products" ON public.products;
DROP POLICY IF EXISTS "Enable update for products" ON public.products;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.products;
DROP POLICY IF EXISTS product_templates_select ON public.product_templates;
DROP POLICY IF EXISTS product_templates_insert ON public.product_templates;
DROP POLICY IF EXISTS product_templates_update ON public.product_templates;
DROP POLICY IF EXISTS product_templates_delete ON public.product_templates;

DO $$
DECLARE t record;
BEGIN
  -- 지금 있는 모든 public 테이블 (orders, order_items, products, product_templates, reviews, kakao_*, admin_login_attempts, order_lookup_attempts …)
  FOR t IN SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t.relname);
  END LOOP;
  FOR t IN SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'S' LOOP
    EXECUTE format('REVOKE ALL ON SEQUENCE public.%I FROM anon, authenticated', t.relname);
  END LOOP;
END $$;

-- 앞으로 만드는 테이블·시퀀스·함수도 anon/authenticated 에게 자동으로 열리지 않게 (필요하면 그때 명시적으로 GRANT)
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
-- 함수는 기본으로 PUBLIC(=anon 포함)에게 실행 권한이 붙으므로 그것도 끕니다 (필요한 함수는 만들 때 GRANT EXECUTE 로 명시)
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- ───────── 2) 함수: 전부 회수한 뒤, 손님 화면에 필요한 것만 다시 허용 ─────────
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;

-- (참고) 트리거·이벤트 트리거 함수(update_updated_at, snapshot_order_item_cost, block_unpublished_order_items,
--  product_templates_touch_updated_at, rls_auto_enable)는 실행 권한이 없어도 트리거는 정상 동작합니다.
-- 이전 고객 화면용 unpublished_product_ids 는 더 이상 쓰지 않아 service_role 전용으로 둡니다.

GRANT EXECUTE ON FUNCTION public.public_products(date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_products_by_ids(uuid[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_upcoming_products() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order(text, text, jsonb, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.order_receipt(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_order(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_orders_by_phone(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_reviews(text, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_review_summary() TO anon, authenticated;

-- ───────── 3) 사진 저장소: 공개 읽기는 유지, anon 업로드/수정/삭제 금지 (관리자는 서버에서 service_role 로 업로드) ─────────
DROP POLICY IF EXISTS "Public upload product images" ON storage.objects;

-- ───────── 4) 검증: 어긋나면 전체 롤백 ─────────
DO $$
DECLARE
  bad text;
  allowed text[] := ARRAY[
    'public_products(date)', 'public_products_by_ids(uuid[])', 'public_upcoming_products()',
    'place_order(text,text,jsonb,text,text,text,text)', 'order_receipt(uuid)', 'lookup_order(text,text)',
    'lookup_orders_by_phone(text,text)', 'cancel_order(text,text)', 'public_reviews(text,integer,integer)', 'public_review_summary()'];
BEGIN
  SELECT string_agg(c.relname, ', ') INTO bad FROM pg_class c
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')
     AND (NOT c.relrowsecurity AND c.relkind IN ('r', 'p')
          OR has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          OR has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'));
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'lockdown check failed: tables still open or without RLS: %', bad; END IF;

  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO bad FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f'
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
     AND p.oid::regprocedure::text <> ALL (allowed);
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'lockdown check failed: functions still executable by anon/authenticated: %', bad; END IF;

  SELECT string_agg(a, ', ') INTO bad FROM unnest(allowed) a
   WHERE NOT has_function_privilege('anon', ('public.' || a)::regprocedure, 'EXECUTE');
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'lockdown check failed: storefront function not executable by anon: %', bad; END IF;

  IF EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'storage.objects'::regclass AND polcmd IN ('a', 'w', 'd', '*')) THEN
    RAISE EXCEPTION 'lockdown check failed: storage.objects still has a write policy';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
