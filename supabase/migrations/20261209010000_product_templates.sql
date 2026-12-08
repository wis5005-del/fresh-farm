-- 프레시팜 상품 라이브러리 (재사용 템플릿)
-- Supabase SQL Editor에서 이 파일 전체를 실행하세요. 여러 번 실행해도 안전합니다.
--
-- 매일 바뀌는 판매 상품(products)과 달리, 자주 파는 상품의 이름·사진·기본 가격을
-- 한 번 저장해 두고 날짜별 상품을 빠르게 만들 때 씁니다.

CREATE TABLE IF NOT EXISTS public.product_templates (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL CHECK (btrim(name) <> ''),
  description   text,
  image_url     text,
  default_price integer CHECK (default_price IS NULL OR default_price >= 0),
  default_stock integer CHECK (default_stock IS NULL OR default_stock >= 0),
  sort_order    integer,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.product_templates IS
  '상품 라이브러리: 자주 파는 상품의 이름·사진·기본 가격. 판매일별 products 행을 빠르게 만들 때 사용';

CREATE INDEX IF NOT EXISTS product_templates_name_idx
  ON public.product_templates (lower(name));

-- updated_at 자동 갱신
CREATE OR REPLACE FUNCTION public.product_templates_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS product_templates_touch_updated_at ON public.product_templates;
CREATE TRIGGER product_templates_touch_updated_at
  BEFORE UPDATE ON public.product_templates
  FOR EACH ROW EXECUTE FUNCTION public.product_templates_touch_updated_at();

-- RLS
-- 현재 /admin 화면은 브라우저에서 anon 키로 products를 직접 쓰고 있습니다.
-- 라이브러리도 같은 방식으로 동작하도록 products와 같은 수준(anon 읽기·쓰기)으로 엽니다.
-- 나중에 관리자 로그인을 Supabase Auth로 바꾸면 아래 쓰기 정책을 authenticated로 좁히세요.
ALTER TABLE public.product_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS product_templates_select ON public.product_templates;
CREATE POLICY product_templates_select ON public.product_templates
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS product_templates_insert ON public.product_templates;
CREATE POLICY product_templates_insert ON public.product_templates
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS product_templates_update ON public.product_templates;
CREATE POLICY product_templates_update ON public.product_templates
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS product_templates_delete ON public.product_templates;
CREATE POLICY product_templates_delete ON public.product_templates
  FOR DELETE TO anon, authenticated USING (true);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_templates TO anon, authenticated;

-- products 삭제 정책
-- 기존 products에는 DELETE 정책이 없어 관리자 "삭제" 버튼과 DELETE API가 0행만 지우고 조용히 실패했습니다.
-- insert/update가 이미 anon에 열려 있으므로 같은 수준으로 맞춥니다. (주문이 참조하는 상품은 FK로 보호됨)
-- 되돌리려면: DROP POLICY "Enable delete for products" ON public.products;
DROP POLICY IF EXISTS "Enable delete for products" ON public.products;
CREATE POLICY "Enable delete for products" ON public.products
  FOR DELETE TO public USING (true);

-- Storage: 기존 정책("Public upload product images", "Public read product images")이
-- product-images 버킷 전체에 anon 업로드·읽기를 이미 허용하므로 추가 정책은 필요 없습니다.

-- PostgREST가 새 테이블을 바로 인식하도록 스키마 캐시 새로고침
NOTIFY pgrst, 'reload schema';
