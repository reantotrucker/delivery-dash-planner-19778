DROP FUNCTION public.conference_report(date, date);

-- SECURITY DEFINER: per-row policies on ~40k products made the report time out.
-- The admin check below is the gate; admins can already read every company.
CREATE FUNCTION public.conference_report(p_from date DEFAULT NULL, p_to date DEFAULT NULL)
RETURNS TABLE (
  company_id uuid,
  company_name text,
  company_slug text,
  driver_id uuid,
  driver_name text,
  total bigint,
  conferred bigint,
  without_products bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false) THEN
    RAISE EXCEPTION 'Apenas administradores podem ver este relatório' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH product_state AS MATERIALIZED (
    SELECT rp.route_id, bool_and(rp.checked2) AS all_checked
    FROM public.route_products rp
    GROUP BY rp.route_id
  ), counts AS (
    SELECT r.company_id, r.driver_id,
           count(*) AS total,
           count(*) FILTER (WHERE ps.all_checked) AS conferred,
           count(*) FILTER (WHERE ps.route_id IS NULL) AS without_products
    FROM public.routes r
    LEFT JOIN product_state ps ON ps.route_id = r.id
    WHERE (p_from IS NULL OR r.date >= p_from)
      AND (p_to IS NULL OR r.date <= p_to)
    GROUP BY r.company_id, r.driver_id
  )
  SELECT c.id, c.name, c.slug, k.driver_id, btrim(d.name),
         coalesce(k.total, 0), coalesce(k.conferred, 0), coalesce(k.without_products, 0)
  FROM public.companies c
  LEFT JOIN counts k ON k.company_id = c.id
  LEFT JOIN public.drivers d ON d.id = k.driver_id
  ORDER BY c.slug, d.name;
END;
$$;

REVOKE ALL ON FUNCTION public.conference_report(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.conference_report(date, date) TO authenticated;