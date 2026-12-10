-- 프레시팜 키오스크 바코드
-- Supabase SQL Editor에서 이 파일 전체를 실행하세요. 여러 번 실행해도 안전합니다.
-- (2026-12-09 운영 DB에 적용 완료)
--
-- 상품은 sale_date마다 따로 등록되므로, 같은 바코드가 다른 판매일에 다시 쓰일 수 있습니다.
-- 그래서 전역 UNIQUE 대신 (barcode, sale_date)에만 고유 인덱스를 겁니다.
-- 같은 날 같은 바코드가 두 개면 키오스크가 어느 상품인지 알 수 없습니다.
-- NULL과 공백 바코드는 "바코드 없음"으로 보고 인덱스에서 제외합니다.
--
-- 키오스크는 스토어와 같은 public_products()로 찾습니다.
-- = 활성 + 판매일이 오늘(한국 시간) + 공개 시각이 없거나 지난 상품.
-- public_products()는 products의 모든 컬럼(p.*)을 돌려주므로 barcode도 자동으로 포함됩니다.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS barcode text;

COMMENT ON COLUMN public.products.barcode IS
  '키오스크 스캐너 바코드. 비어 있지 않은 값은 같은 판매일에 하나만 허용합니다.';

CREATE UNIQUE INDEX IF NOT EXISTS products_barcode_sale_date_key
  ON public.products (barcode, sale_date)
  WHERE barcode IS NOT NULL AND btrim(barcode) <> '';

NOTIFY pgrst, 'reload schema';
