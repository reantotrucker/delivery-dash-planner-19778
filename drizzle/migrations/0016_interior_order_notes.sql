CREATE TABLE public.interior_order_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  pedido_id text NOT NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  author_id uuid NOT NULL DEFAULT auth.uid(),
  author_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX interior_order_notes_pedido_idx
  ON public.interior_order_notes (company_id, pedido_id, created_at);

CREATE OR REPLACE FUNCTION public.stamp_interior_order_note()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.author_id := auth.uid();
    NEW.author_name := COALESCE(
      (SELECT COALESCE(NULLIF(btrim(p.full_name), ''), p.email) FROM public.profiles p WHERE p.id = auth.uid()),
      'Usuário'
    );
    NEW.created_at := now();
    NEW.updated_at := NEW.created_at;
  ELSE
    NEW.company_id := OLD.company_id;
    NEW.pedido_id := OLD.pedido_id;
    NEW.author_id := OLD.author_id;
    NEW.author_name := OLD.author_name;
    NEW.created_at := OLD.created_at;
    IF NEW.body IS DISTINCT FROM OLD.body THEN
      NEW.updated_at := now();
    ELSE
      NEW.updated_at := OLD.updated_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.stamp_interior_order_note() FROM public, anon, authenticated;

CREATE TRIGGER stamp_interior_order_note
  BEFORE INSERT OR UPDATE ON public.interior_order_notes
  FOR EACH ROW EXECUTE FUNCTION public.stamp_interior_order_note();

ALTER TABLE public.interior_order_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.interior_order_notes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interior_order_notes TO authenticated;
GRANT ALL ON public.interior_order_notes TO service_role;

CREATE POLICY "Stock 360 users can view interior notes"
  ON public.interior_order_notes FOR SELECT TO authenticated
  USING (
    company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
    AND (SELECT public.has_company_access((SELECT auth.uid()), (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')))
  );

CREATE POLICY "Stock 360 checkers can create interior notes"
  ON public.interior_order_notes FOR INSERT TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
    AND (SELECT public.has_company_access((SELECT auth.uid()), (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')))
    AND (SELECT (NOT public.has_role((SELECT auth.uid()), 'comercial'::public.app_role)) OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  );

CREATE POLICY "Authors can edit their interior notes"
  ON public.interior_order_notes FOR UPDATE TO authenticated
  USING (
    author_id = (SELECT auth.uid())
    AND company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
    AND (SELECT public.has_company_access((SELECT auth.uid()), (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')))
    AND (SELECT (NOT public.has_role((SELECT auth.uid()), 'comercial'::public.app_role)) OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  )
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
  );

CREATE POLICY "Authors and admins can delete interior notes"
  ON public.interior_order_notes FOR DELETE TO authenticated
  USING (
    company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
    AND (SELECT public.has_company_access((SELECT auth.uid()), (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')))
    AND (
      (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      OR (
        author_id = (SELECT auth.uid())
        AND (SELECT (NOT public.has_role((SELECT auth.uid()), 'comercial'::public.app_role)) OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      )
    )
  );