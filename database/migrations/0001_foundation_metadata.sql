CREATE TABLE IF NOT EXISTS public.system_metadata (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.system_metadata (key, value)
VALUES ('application_identity', 'mgt-drop-dash')
ON CONFLICT (key) DO UPDATE
SET value = EXCLUDED.value, updated_at = now();
