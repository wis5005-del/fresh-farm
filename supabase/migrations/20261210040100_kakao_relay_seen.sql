-- 카톡 릴레이(안드로이드 폰) 마지막 연결 시각 (추가만 함)
ALTER TABLE public.kakao_settings ADD COLUMN IF NOT EXISTS relay_last_seen_at timestamptz;
ALTER TABLE public.kakao_settings ADD COLUMN IF NOT EXISTS relay_info text;
NOTIFY pgrst, 'reload schema';
