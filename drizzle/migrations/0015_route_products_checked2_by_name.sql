ALTER TABLE public.route_products ADD COLUMN IF NOT EXISTS checked2_by_name text;

UPDATE public.route_products rp
SET checked2_by_name = COALESCE(NULLIF(btrim(p.full_name), ''), p.email)
FROM public.profiles p
WHERE rp.checked2_by = p.id
  AND rp.checked2 = true
  AND rp.checked2_by_name IS NULL;