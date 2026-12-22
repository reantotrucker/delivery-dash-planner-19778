CREATE TABLE public.technical_call_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  os_id text NOT NULL CHECK (char_length(os_id) BETWEEN 1 AND 100),
  os_numero text CHECK (os_numero IS NULL OR char_length(os_numero) <= 50),
  client text CHECK (client IS NULL OR char_length(client) <= 300),
  route_id uuid REFERENCES public.routes(id) ON DELETE SET NULL,
  sent_by uuid,
  sent_by_name text,
  sent_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, os_id)
);

CREATE INDEX technical_call_routes_route_id_idx ON public.technical_call_routes (route_id);

GRANT SELECT, INSERT ON public.technical_call_routes TO authenticated;
GRANT ALL ON public.technical_call_routes TO service_role;

ALTER TABLE public.technical_call_routes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company members can view sent technical calls" ON public.technical_call_routes
FOR SELECT TO authenticated
USING (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  OR public.has_company_access((SELECT auth.uid()), company_id)
);

CREATE POLICY "Admins can register sent technical calls" ON public.technical_call_routes
FOR INSERT TO authenticated
WITH CHECK (
  (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
  AND sent_by = (SELECT auth.uid())
);

-- Cria a rota e registra o envio na mesma transação (as políticas de quem chama continuam valendo).
CREATE OR REPLACE FUNCTION public.send_technical_call_to_route(
  _company_id uuid,
  _os_id text,
  _os_numero text,
  _client text,
  _address text,
  _neighborhood text,
  _city text,
  _cep text,
  _observation text,
  _date date,
  _period public.period_type,
  _driver_id uuid,
  _vehicle_id uuid,
  _payment_method_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $$
DECLARE
  _route_id uuid := gen_random_uuid();
  _name text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.technical_call_routes t WHERE t.company_id = _company_id AND t.os_id = _os_id) THEN
    RAISE EXCEPTION 'CHAMADO_JA_ENVIADO' USING ERRCODE = 'unique_violation';
  END IF;

  INSERT INTO public.routes (id, company_id, date, period, client, neighborhood, address, city, cep,
                             observation, driver_id, vehicle_id, payment_method_id)
  VALUES (_route_id, _company_id, _date, _period, _client, _neighborhood, _address, _city, _cep,
          _observation, _driver_id, _vehicle_id, _payment_method_id);

  SELECT COALESCE(NULLIF(btrim(p.full_name), ''), p.email) INTO _name
  FROM public.profiles p WHERE p.id = auth.uid();

  INSERT INTO public.technical_call_routes (company_id, os_id, os_numero, client, route_id, sent_by, sent_by_name)
  VALUES (_company_id, _os_id, _os_numero, left(_client, 300), _route_id, auth.uid(), COALESCE(_name, 'Usuário'));

  RETURN _route_id;
END;
$$;

REVOKE ALL ON FUNCTION public.send_technical_call_to_route(uuid, text, text, text, text, text, text, text, text, date, public.period_type, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_technical_call_to_route(uuid, text, text, text, text, text, text, text, text, date, public.period_type, uuid, uuid, uuid) TO authenticated;