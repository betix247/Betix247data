CREATE TABLE IF NOT EXISTS public.withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  withdrawal_date date NOT NULL,
  bank_id uuid NOT NULL REFERENCES public.bank_records(id) ON DELETE RESTRICT,
  bank_short_name text NOT NULL,
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE RESTRICT,
  username text NOT NULL CHECK (char_length(username) BETWEEN 1 AND 100),
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  utr_number text NOT NULL CHECK (char_length(utr_number) BETWEEN 1 AND 200),
  remark text CHECK (remark IS NULL OR char_length(remark) <= 2000),
  status text NOT NULL DEFAULT 'success'
    CHECK (status IN ('success', 'pending', 'failed')),
  done_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  done_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.withdrawals ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.withdrawals TO service_role;

CREATE INDEX IF NOT EXISTS withdrawals_date_created_at_idx
ON public.withdrawals (withdrawal_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS withdrawals_bank_id_idx
ON public.withdrawals (bank_id);

CREATE INDEX IF NOT EXISTS withdrawals_client_id_idx
ON public.withdrawals (client_id);
