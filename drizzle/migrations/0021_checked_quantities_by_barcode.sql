ALTER TABLE public.route_products
  ADD COLUMN checked_qty numeric NOT NULL DEFAULT 0,
  ADD COLUMN checked2_qty numeric NOT NULL DEFAULT 0;
ALTER TABLE public.expedition_order_items
  ADD COLUMN checked_qty numeric NOT NULL DEFAULT 0,
  ADD COLUMN checked2_qty numeric NOT NULL DEFAULT 0;
UPDATE public.route_products
  SET checked_qty = CASE WHEN checked THEN quantity ELSE 0 END,
      checked2_qty = CASE WHEN checked2 THEN quantity ELSE 0 END
  WHERE checked OR checked2;
UPDATE public.expedition_order_items
  SET checked_qty = CASE WHEN checked THEN quantity ELSE 0 END,
      checked2_qty = CASE WHEN checked2 THEN quantity ELSE 0 END
  WHERE checked OR checked2;

-- Marcar/desmarcar por toque mantém a quantidade conferida coerente
CREATE FUNCTION public.sync_checked_quantities() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.checked THEN
    NEW.checked_qty := NEW.quantity;
  ELSIF TG_OP = 'UPDATE' AND OLD.checked THEN
    NEW.checked_qty := 0;
  END IF;
  IF NEW.checked2 THEN
    NEW.checked2_qty := NEW.quantity;
  ELSIF TG_OP = 'UPDATE' AND OLD.checked2 THEN
    NEW.checked2_qty := 0;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sync_checked_quantities BEFORE INSERT OR UPDATE ON public.route_products
  FOR EACH ROW EXECUTE FUNCTION public.sync_checked_quantities();
CREATE TRIGGER sync_checked_quantities BEFORE INSERT OR UPDATE ON public.expedition_order_items
  FOR EACH ROW EXECUTE FUNCTION public.sync_checked_quantities();

-- Soma uma leitura. Produto já completo não muda: vale quem conferiu primeiro.
CREATE FUNCTION public.confer_route_product(_product_id uuid, _step integer, _qty numeric)
RETURNS public.route_products LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  r public.route_products;
  _name text := (SELECT COALESCE(NULLIF(btrim(p.full_name), ''), p.email) FROM public.profiles p WHERE p.id = auth.uid());
BEGIN
  IF _step IS NULL OR _step NOT IN (1, 2) OR _qty IS NULL OR _qty <= 0 THEN
    RAISE EXCEPTION 'Quantidade ou etapa inválida' USING ERRCODE = '22023';
  END IF;
  IF _step = 1 THEN
    UPDATE public.route_products SET
      checked_qty = LEAST(quantity, checked_qty + _qty), checked = (checked_qty + _qty >= quantity),
      checked_at = now(), checked_by = auth.uid(), checked_by_name = _name
    WHERE id = _product_id AND NOT checked RETURNING * INTO r;
  ELSE
    UPDATE public.route_products SET
      checked2_qty = LEAST(quantity, checked2_qty + _qty), checked2 = (checked2_qty + _qty >= quantity),
      checked2_at = now(), checked2_by = auth.uid(), checked2_by_name = _name
    WHERE id = _product_id AND NOT checked2 RETURNING * INTO r;
  END IF;
  IF r.id IS NULL THEN
    SELECT * INTO r FROM public.route_products
      WHERE id = _product_id AND (CASE WHEN _step = 1 THEN checked ELSE checked2 END);
    IF r.id IS NULL THEN
      RAISE EXCEPTION 'Sem permissão para conferir este produto' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN r;
END $$;

CREATE FUNCTION public.confer_expedition_item(_item_id uuid, _step integer, _qty numeric)
RETURNS public.expedition_order_items LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r public.expedition_order_items;
BEGIN
  IF _step IS NULL OR _step NOT IN (1, 2) OR _qty IS NULL OR _qty <= 0 THEN
    RAISE EXCEPTION 'Quantidade ou etapa inválida' USING ERRCODE = '22023';
  END IF;
  IF _step = 1 THEN
    UPDATE public.expedition_order_items SET
      checked_qty = LEAST(quantity, checked_qty + _qty), checked = (checked_qty + _qty >= quantity),
      checked_at = now(), checked_by = auth.uid()
    WHERE id = _item_id AND NOT checked RETURNING * INTO r;
  ELSE
    UPDATE public.expedition_order_items SET
      checked2_qty = LEAST(quantity, checked2_qty + _qty), checked2 = (checked2_qty + _qty >= quantity),
      checked2_at = now(), checked2_by = auth.uid()
    WHERE id = _item_id AND NOT checked2 RETURNING * INTO r;
  END IF;
  IF r.id IS NULL THEN
    SELECT * INTO r FROM public.expedition_order_items
      WHERE id = _item_id AND (CASE WHEN _step = 1 THEN checked ELSE checked2 END);
    IF r.id IS NULL THEN
      RAISE EXCEPTION 'Sem permissão para conferir este produto' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN r;
END $$;

-- Importar Omie: NULL = produto conferido por inteiro; número = conferência parcial
ALTER TABLE public.omie_invoice_checks
  ADD COLUMN quantity_checked numeric CHECK (quantity_checked IS NULL OR quantity_checked > 0);
COMMENT ON COLUMN public.omie_invoice_checks.quantity_checked IS 'NULL = conferido por inteiro; número = quantidade parcial já conferida';
GRANT UPDATE (quantity_checked) ON public.omie_invoice_checks TO authenticated;
CREATE POLICY "Checkers can complete partial invoice checks" ON public.omie_invoice_checks
  FOR UPDATE TO authenticated
  USING (
    quantity_checked IS NOT NULL AND (
      (SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role))
      OR ((SELECT public.has_role((SELECT auth.uid()), 'motorista'::app_role) OR public.has_role((SELECT auth.uid()), 'expedicao'::app_role))
          AND public.has_company_access((SELECT auth.uid()), company_id))
    )
  )
  WITH CHECK (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role))
    OR ((SELECT public.has_role((SELECT auth.uid()), 'motorista'::app_role) OR public.has_role((SELECT auth.uid()), 'expedicao'::app_role))
        AND public.has_company_access((SELECT auth.uid()), company_id))
  );
CREATE TRIGGER stamp_omie_invoice_check_update BEFORE UPDATE ON public.omie_invoice_checks
  FOR EACH ROW EXECUTE FUNCTION public.stamp_omie_invoice_check();

CREATE FUNCTION public.confer_invoice_product(
  _company_id uuid, _doc_type text, _nf_number text, _item_index integer,
  _product_code text, _product_name text, _qty numeric, _total numeric)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF _qty IS NULL OR _qty <= 0 OR _total IS NULL OR _total <= 0 THEN
    RAISE EXCEPTION 'Quantidade inválida' USING ERRCODE = '22023';
  END IF;
  -- Duas leituras ao mesmo tempo do mesmo produto entram em fila
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|', _company_id, _doc_type, _nf_number, _item_index), 0));
  UPDATE public.omie_invoice_checks c
    SET quantity_checked = CASE WHEN c.quantity_checked + _qty >= _total THEN NULL ELSE c.quantity_checked + _qty END
    WHERE c.company_id = _company_id AND c.doc_type = _doc_type AND c.nf_number = _nf_number
      AND c.item_index = _item_index AND c.quantity_checked IS NOT NULL;
  IF FOUND THEN RETURN; END IF;
  INSERT INTO public.omie_invoice_checks (company_id, doc_type, nf_number, item_index, product_code, product_name, quantity_checked)
    VALUES (_company_id, _doc_type, _nf_number, _item_index, _product_code, _product_name,
            CASE WHEN _qty >= _total THEN NULL ELSE _qty END)
    ON CONFLICT (company_id, doc_type, nf_number, item_index) DO NOTHING;
END $$;

REVOKE ALL ON FUNCTION public.confer_route_product(uuid, integer, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confer_expedition_item(uuid, integer, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confer_invoice_product(uuid, text, text, integer, text, text, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confer_route_product(uuid, integer, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confer_expedition_item(uuid, integer, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confer_invoice_product(uuid, text, text, integer, text, text, numeric, numeric) TO authenticated;