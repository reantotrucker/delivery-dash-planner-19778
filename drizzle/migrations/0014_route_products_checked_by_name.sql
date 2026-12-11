ALTER TABLE public.route_products ADD COLUMN IF NOT EXISTS checked_by_name text;

UPDATE public.route_products rp
SET checked_by_name = COALESCE(NULLIF(btrim(p.full_name), ''), p.email)
FROM public.profiles p
WHERE rp.checked = true AND rp.checked_by = p.id AND rp.checked_by_name IS NULL;