-- MGT Phase 2C: authenticated identity and persistent API support.
-- Additive only. Never drops or rewrites existing business records.
ALTER TABLE public.quotes
  ADD COLUMN requested_fulfilment_mode text CHECK (requested_fulfilment_mode IS NULL OR requested_fulfilment_mode IN ('collection_delivery','branch_dropoff','onsite')),
  ADD COLUMN request_scope jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE public.auth_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  account_type text NOT NULL CHECK (account_type IN ('customer','staff')),
  customer_id uuid UNIQUE REFERENCES public.customers(id) ON DELETE RESTRICT,
  staff_id uuid UNIQUE REFERENCES public.staff_profiles(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','disabled','pending_verification')),
  email_verified_at timestamptz,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (account_type = 'customer' AND customer_id IS NOT NULL AND staff_id IS NULL)
    OR (account_type = 'staff' AND staff_id IS NOT NULL AND customer_id IS NULL)
  )
);
CREATE UNIQUE INDEX auth_users_email_lower_uq ON public.auth_users (lower(email));
CREATE INDEX auth_users_staff_status_idx ON public.auth_users(staff_id,status) WHERE staff_id IS NOT NULL;

CREATE TABLE public.auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  user_agent text NOT NULL DEFAULT '',
  ip_fingerprint text NOT NULL DEFAULT '',
  CHECK (expires_at > created_at)
);
CREATE INDEX auth_sessions_user_active_idx ON public.auth_sessions(user_id,expires_at DESC) WHERE revoked_at IS NULL;

CREATE TABLE public.auth_password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_password_reset_user_idx ON public.auth_password_reset_tokens(user_id,expires_at DESC);

CREATE TABLE public.api_idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  response_status integer,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  UNIQUE(actor_id,idempotency_key)
);
CREATE INDEX api_idempotency_expiry_idx ON public.api_idempotency_keys(expires_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.auth_users, public.auth_sessions, public.auth_password_reset_tokens,
  public.api_idempotency_keys TO mgt_app;
