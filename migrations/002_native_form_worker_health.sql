BEGIN;
CREATE TABLE public.native_form_worker_health (
  id integer PRIMARY KEY CHECK (id = 1),
  last_started_at timestamptz,
  last_completed_at timestamptz,
  last_successful_at timestamptz,
  last_status text CHECK (last_status IN ('succeeded', 'failed'))
);
INSERT INTO public.native_form_worker_health (id) VALUES (1);
COMMIT;
