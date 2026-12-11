ALTER TABLE public.interior_order_notes
  ADD COLUMN edited_by uuid,
  ADD COLUMN edited_by_name text;

CREATE OR REPLACE FUNCTION public.stamp_interior_order_note()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _name text;
BEGIN
  _name := COALESCE(
    (SELECT COALESCE(NULLIF(btrim(p.full_name), ''), p.email) FROM public.profiles p WHERE p.id = auth.uid()),
    'Usuário'
  );
  IF TG_OP = 'INSERT' THEN
    NEW.author_id := auth.uid();
    NEW.author_name := _name;
    NEW.created_at := now();
    NEW.updated_at := NEW.created_at;
    NEW.edited_by := NULL;
    NEW.edited_by_name := NULL;
  ELSE
    NEW.company_id := OLD.company_id;
    NEW.pedido_id := OLD.pedido_id;
    NEW.author_id := OLD.author_id;
    NEW.author_name := OLD.author_name;
    NEW.created_at := OLD.created_at;
    IF NEW.body IS DISTINCT FROM OLD.body THEN
      NEW.updated_at := now();
      NEW.edited_by := auth.uid();
      NEW.edited_by_name := _name;
    ELSE
      NEW.updated_at := OLD.updated_at;
      NEW.edited_by := OLD.edited_by;
      NEW.edited_by_name := OLD.edited_by_name;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.stamp_interior_order_note() FROM public, anon, authenticated;

ALTER TABLE public.interior_order_notes DISABLE TRIGGER stamp_interior_order_note;
UPDATE public.interior_order_notes
  SET edited_by = author_id, edited_by_name = author_name
  WHERE updated_at > created_at AND edited_by IS NULL;
ALTER TABLE public.interior_order_notes ENABLE TRIGGER stamp_interior_order_note;

ALTER POLICY "Authors can edit their interior notes" ON public.interior_order_notes
  RENAME TO "Stock 360 checkers can edit interior notes";
ALTER POLICY "Stock 360 checkers can edit interior notes" ON public.interior_order_notes
  USING (
    company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
    AND (SELECT public.has_company_access((SELECT auth.uid()), (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')))
    AND (SELECT (NOT public.has_role((SELECT auth.uid()), 'comercial'::public.app_role)) OR public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  )
  WITH CHECK (
    company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
  );

ALTER POLICY "Authors and admins can delete interior notes" ON public.interior_order_notes
  RENAME TO "Admins can delete interior notes";
ALTER POLICY "Admins can delete interior notes" ON public.interior_order_notes
  USING (
    company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
    AND (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  );