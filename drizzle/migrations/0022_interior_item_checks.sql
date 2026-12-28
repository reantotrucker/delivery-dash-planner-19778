CREATE TABLE public.interior_item_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  pedido_id text NOT NULL CHECK (char_length(pedido_id) BETWEEN 1 AND 100),
  cycle text NOT NULL DEFAULT '' CHECK (char_length(cycle) <= 60),
  produto_id text NOT NULL CHECK (char_length(produto_id) BETWEEN 1 AND 100),
  quantity_checked numeric NOT NULL CHECK (quantity_checked > 0),
  checked_by uuid NOT NULL DEFAULT auth.uid(),
  checked_by_name text NOT NULL DEFAULT '',
  checked_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, pedido_id, cycle, produto_id)
);
COMMENT ON COLUMN public.interior_item_checks.cycle IS 'Momento em que a conferência foi reaberta (vazio = primeira vez); refazer a conferência começa do zero';

REVOKE ALL ON public.interior_item_checks FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.interior_item_checks TO authenticated;
GRANT UPDATE (quantity_checked) ON public.interior_item_checks TO authenticated;
GRANT ALL ON public.interior_item_checks TO service_role;
ALTER TABLE public.interior_item_checks ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_check_interior(_company_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT _company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
    AND public.has_company_access(auth.uid(), _company_id)
    AND (NOT public.has_role(auth.uid(), 'comercial'::public.app_role) OR public.has_role(auth.uid(), 'admin'::public.app_role))
$$;
REVOKE ALL ON FUNCTION public.can_check_interior(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_check_interior(uuid) TO authenticated;

CREATE POLICY "Stock 360 users can view interior checks" ON public.interior_item_checks
  FOR SELECT TO authenticated
  USING (
    company_id = (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')
    AND (SELECT public.has_company_access((SELECT auth.uid()), (SELECT c.id FROM public.companies c WHERE c.slug = 'stock360')))
  );
CREATE POLICY "Interior checkers can add checks" ON public.interior_item_checks
  FOR INSERT TO authenticated WITH CHECK (public.can_check_interior(company_id));
CREATE POLICY "Interior checkers can update checks" ON public.interior_item_checks
  FOR UPDATE TO authenticated USING (public.can_check_interior(company_id)) WITH CHECK (public.can_check_interior(company_id));
CREATE POLICY "Interior checkers can remove checks" ON public.interior_item_checks
  FOR DELETE TO authenticated USING (public.can_check_interior(company_id));

CREATE FUNCTION public.stamp_interior_item_check() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.checked_by := auth.uid();
  NEW.checked_by_name := COALESCE(
    (SELECT COALESCE(NULLIF(btrim(p.full_name), ''), p.email) FROM public.profiles p WHERE p.id = auth.uid()), 'Usuário');
  NEW.checked_at := now();
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.stamp_interior_item_check() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER stamp_interior_item_check BEFORE INSERT OR UPDATE ON public.interior_item_checks
  FOR EACH ROW EXECUTE FUNCTION public.stamp_interior_item_check();

-- Soma uma conferência. Produto já completo não muda: vale quem conferiu primeiro.
CREATE FUNCTION public.confer_interior_item(
  _company_id uuid, _pedido_id text, _cycle text, _produto_id text, _qty numeric, _total numeric)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF _qty IS NULL OR _qty <= 0 OR _total IS NULL OR _total <= 0 THEN
    RAISE EXCEPTION 'Quantidade inválida' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.interior_item_checks AS c (company_id, pedido_id, cycle, produto_id, quantity_checked)
    VALUES (_company_id, _pedido_id, _cycle, _produto_id, LEAST(_qty, _total))
    ON CONFLICT (company_id, pedido_id, cycle, produto_id) DO UPDATE
      SET quantity_checked = LEAST(_total, c.quantity_checked + _qty)
      WHERE c.quantity_checked < _total;
END $$;
REVOKE ALL ON FUNCTION public.confer_interior_item(uuid, text, text, text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confer_interior_item(uuid, text, text, text, numeric, numeric) TO authenticated;