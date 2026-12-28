CREATE TABLE public.interior_omie_conferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  numero_pedido_omie text NOT NULL,
  pedido_id text NOT NULL,
  conferido_by uuid,
  conferido_by_name text,
  conferido_at timestamp with time zone NOT NULL DEFAULT now(),
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (company_id, numero_pedido_omie)
);

GRANT SELECT ON public.interior_omie_conferences TO authenticated;
GRANT ALL ON public.interior_omie_conferences TO service_role;

ALTER TABLE public.interior_omie_conferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company members can read interior omie conferences"
ON public.interior_omie_conferences
FOR SELECT
TO authenticated
USING (
  company_id IN (
    SELECT uc.company_id
    FROM public.user_companies uc
    WHERE uc.user_id = (SELECT auth.uid())
  )
  OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))
);