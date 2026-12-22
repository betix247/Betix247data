CREATE TABLE IF NOT EXISTS public.bonuses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bonus_date date NOT NULL,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  username text NOT NULL CHECK (char_length(username) BETWEEN 1 AND 100),
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  remark text CHECK (remark IS NULL OR char_length(remark) <= 2000),
  done_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  done_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bonuses ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE
ON public.bonuses TO service_role;

CREATE INDEX IF NOT EXISTS bonuses_date_created_at_idx
ON public.bonuses (bonus_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS bonuses_client_id_idx
ON public.bonuses (client_id);
