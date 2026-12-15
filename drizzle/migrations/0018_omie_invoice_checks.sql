CREATE TABLE public.omie_invoice_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('nfe','nfce')),
  nf_number text NOT NULL CHECK (nf_number ~ '^[0-9]{1,20}$'),
  item_index integer NOT NULL CHECK (item_index >= 0),
  product_code text,
  product_name text NOT NULL CHECK (char_length(product_name) BETWEEN 1 AND 500),
  checked_by uuid,
  checked_by_name text,
  checked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, doc_type, nf_number, item_index)
);

GRANT SELECT, INSERT, DELETE ON public.omie_invoice_checks TO authenticated;
GRANT ALL ON public.omie_invoice_checks TO service_role;

ALTER TABLE public.omie_invoice_checks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.stamp_omie_invoice_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  NEW.checked_by := auth.uid();
  NEW.checked_by_name := COALESCE(
    (SELECT COALESCE(NULLIF(btrim(p.full_name), ''), p.email) FROM public.profiles p WHERE p.id = auth.uid()),
    'Usuário'
  );
  NEW.checked_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.stamp_omie_invoice_check() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER stamp_omie_invoice_check
BEFORE INSERT ON public.omie_invoice_checks
FOR EACH ROW EXECUTE FUNCTION public.stamp_omie_invoice_check();

CREATE POLICY "Checkers can view invoice checks" ON public.omie_invoice_checks
FOR SELECT TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  OR (
    (SELECT public.has_role((SELECT auth.uid()), 'motorista'::public.app_role)
         OR public.has_role((SELECT auth.uid()), 'expedicao'::public.app_role))
    AND public.has_company_access((SELECT auth.uid()), company_id)
  )
);

CREATE POLICY "Checkers can mark invoice checks" ON public.omie_invoice_checks
FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  OR (
    (SELECT public.has_role((SELECT auth.uid()), 'motorista'::public.app_role)
         OR public.has_role((SELECT auth.uid()), 'expedicao'::public.app_role))
    AND public.has_company_access((SELECT auth.uid()), company_id)
  )
);

CREATE POLICY "Checkers can unmark invoice checks" ON public.omie_invoice_checks
FOR DELETE TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  OR (
    (SELECT public.has_role((SELECT auth.uid()), 'motorista'::public.app_role)
         OR public.has_role((SELECT auth.uid()), 'expedicao'::public.app_role))
    AND public.has_company_access((SELECT auth.uid()), company_id)
  )
);