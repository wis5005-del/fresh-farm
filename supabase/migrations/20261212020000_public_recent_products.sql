-- 빈 홈 화면 "지난 인기 구성" 미리보기용 공개 RPC (읽기 전용)
-- 오늘(한국 시간) 이전 90일 안에 판매된 상품을 이름 기준으로 하나씩, 많이 팔린 순 → 최근 판매 순으로 돌려줘요.
-- 매입가·재고·바코드 같은 내부 값은 내보내지 않고, 판매 수량도 정렬에만 쓰고 돌려주지 않아요.
CREATE OR REPLACE FUNCTION public.public_recent_products(p_limit integer DEFAULT 4)
RETURNS TABLE (id uuid, name text, price integer, image_url text, weight text, composition text, sale_date date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH today AS (SELECT (now() AT TIME ZONE 'Asia/Seoul')::date AS d),
  past AS (
    SELECT DISTINCT ON (lower(btrim(p.name)))
           p.id, p.name, p.price, p.image_url, p.weight, p.composition, p.sale_date
    FROM public.products p, today t
    WHERE p.is_active
      AND p.sale_date < t.d
      AND p.sale_date >= t.d - 90
      AND (p.publish_at IS NULL OR p.publish_at <= now())
    ORDER BY lower(btrim(p.name)), p.sale_date DESC, p.created_at DESC
  ),
  sold AS (
    SELECT lower(btrim(oi.product_name)) AS k, sum(oi.quantity)::bigint AS qty
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.status <> 'cancelled'
    GROUP BY 1
  )
  SELECT past.id, past.name, past.price, past.image_url, past.weight, past.composition, past.sale_date
  FROM past
  LEFT JOIN sold ON sold.k = lower(btrim(past.name))
  ORDER BY coalesce(sold.qty, 0) DESC, past.sale_date DESC, past.name ASC
  LIMIT least(greatest(coalesce(p_limit, 4), 1), 8)
$$;

REVOKE ALL ON FUNCTION public.public_recent_products(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.public_recent_products(integer) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
