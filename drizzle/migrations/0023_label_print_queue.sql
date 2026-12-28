CREATE TABLE public.label_print_agents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id), token_hash text NOT NULL UNIQUE, name text NOT NULL DEFAULT 'ISD 15', last_seen_at timestamptz, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.label_print_agents TO service_role;
ALTER TABLE public.label_print_agents ENABLE ROW LEVEL SECURITY;
CREATE INDEX label_print_agents_company_idx ON public.label_print_agents(company_id);
CREATE UNIQUE INDEX label_print_agents_one_active ON public.label_print_agents(company_id) WHERE revoked_at IS NULL;
CREATE TABLE public.label_print_jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id), request_id uuid NOT NULL, created_by uuid NOT NULL, title text NOT NULL, pages jsonb NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','printing','submitted','failed','uncertain','cancelled')), agent_id uuid REFERENCES public.label_print_agents(id), claimed_at timestamptz, finished_at timestamptz, message text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(company_id,request_id));
GRANT ALL ON public.label_print_jobs TO service_role;
ALTER TABLE public.label_print_jobs ENABLE ROW LEVEL SECURITY;
CREATE INDEX label_print_jobs_queue_idx ON public.label_print_jobs(company_id,status,created_at,id);
CREATE INDEX label_print_jobs_agent_idx ON public.label_print_jobs(agent_id);
CREATE INDEX label_print_jobs_creator_idx ON public.label_print_jobs(created_by);
CREATE FUNCTION public.claim_label_print_job(p_agent_id uuid) RETURNS SETOF public.label_print_jobs LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
RETURN QUERY WITH candidate AS (SELECT j.id FROM public.label_print_jobs j JOIN public.label_print_agents a ON a.company_id=j.company_id WHERE a.id=p_agent_id AND a.revoked_at IS NULL AND j.status='queued' ORDER BY j.created_at,j.id LIMIT 1 FOR UPDATE OF j SKIP LOCKED) UPDATE public.label_print_jobs j SET status='printing',agent_id=p_agent_id,claimed_at=now() FROM candidate c WHERE j.id=c.id RETURNING j.*;
END $$;
REVOKE ALL ON FUNCTION public.claim_label_print_job(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_label_print_job(uuid) TO service_role;