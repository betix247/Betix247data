ALTER TABLE public.clients
ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

UPDATE public.clients
SET is_active = true
WHERE is_active IS NULL;

GRANT SELECT (id, username, mobile_number, remark, is_active, created_at, updated_at),
      INSERT (username, mobile_number, remark, is_active),
      UPDATE (username, mobile_number, remark, is_active)
ON public.clients TO service_role;
