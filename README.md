# Login

For local development, set these server-side variables in `.env.local`:

```env
SUPABASE_URL=your-supabase-project-url
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

Keep the service role key secret: it bypasses row-level security and must never be exposed to the browser or committed. Run `npm run dev` and open http://localhost:3000. Restart the server after changing environment variables. Login checks `public.users.user_name` and verifies `public.users.password` as a bcrypt hash on the server. Passwords longer than 72 UTF-8 bytes are rejected. After signing in, you will see the empty dashboard; signing out returns you to the login page.

Use the Supabase project's secret key (`sb_secret_...`) or legacy `service_role` key, not its publishable or `anon` key. `.env.local` takes precedence over `.env`, so update `.env.local` if both exist.

For login and user creation, grant the service role access in the Supabase SQL Editor:

```sql
GRANT SELECT (id, user_name, password, role), INSERT (user_name, password, role),
  UPDATE (user_name, password, role), DELETE
ON TABLE public.users TO service_role;
```

The Add user page is available at `/add-user` after login. Only an account whose current `users.role` is `admin` can list, create, edit, or delete users. Admin accounts cannot be deleted, although their role can be changed. New accounts have the `user` role and bcrypt-hashed passwords (minimum 8 characters, maximum 72 UTF-8 bytes). Changing a password or deleting a user invalidates that user's temporary sessions. Access is checked on the server. Existing sessions may need to sign in again after code changes or a server restart. Other sidebar sections currently show placeholders at their own root-level URLs.

Only administrators can add banks at `/add-bank`. Non-secret bank details are stored in `public.bank_records`; new records receive `Status = 'Active'`. Passwords, full card digits, CVV and PINs are deliberately not submitted or stored in plaintext.

Grant the service role only the bank columns used by the application:

```sql
GRANT SELECT (id, short_name, "Status")
ON public.bank_records TO service_role;

GRANT INSERT (
  short_name, bank_name, holder_name, account_number, ifsc_code,
  buy_date, start_date, end_date, vendor_name, rent, opening_balance,
  banking_username, banking_password, card_number, card_expiry,
  atm_pin, atm_cvv, upi_pin, login_pin, t_pin, "Status"
) ON public.bank_records TO service_role;
```

The `/deposit` page saves entries to `public.deposits` for signed-in users. The bank dropdown only shows `public.bank_records` where `Status` is `active` (case-insensitive); the server verifies the selected bank and derives "Done by" from the session when saving. The server's service role needs `SELECT` on the bank's `id`, `short_name`, and `"Status"` columns and `INSERT` on `public.deposits`. If a save cannot be confirmed, check database entries before retrying.

`/deposit-data` is the full deposit report. It supports quick date ranges, custom from/to dates, bank and text filters, pagination, and a one-click Excel-compatible `.xls` download of every filtered row.

Deposit entries appear below the form. The list defaults to today, supports last 3, 7, 15, or 30 days, and allows 10, 25, 50, or 100 entries per page. The service role also needs `SELECT` on the listing columns in `public.deposits`.

Deposit entries can be filtered by bank and searched by username or UTR. Signed-in users can edit an entry; the original "Done by" value remains unchanged. The service role needs `UPDATE` on the editable deposit columns (`deposit_date`, `bank_id`, `bank_short_name`, `username`, `amount`, `utr_number`, `remark`).

```sql
GRANT UPDATE (
  deposit_date, bank_id, bank_short_name, username,
  amount, utr_number, remark
) ON public.deposits TO service_role;
```

API routes are separated by responsibility: `/api/login` only handles login/session state, `/api/users` handles user management, `/api/banks` and `/api/banks/options` handle banks, `/api/clients` handles the shared client directory, `/api/deposits` handles deposits, and `/api/profile` returns the signed-in username.

Clients are stored separately from login accounts in `public.clients`. A client username is added automatically with blank mobile number and remark when a deposit is saved or edited. Administrators can add/search/edit clients at `/user-data`; the same client records can be reused for withdrawals later.

The `/bonus` page allows signed-in users to choose an existing client from suggestions and save a bonus. The server re-verifies the selected client and derives "Done by" from the session. Run [supabase/bonuses.sql](supabase/bonuses.sql) after the clients SQL. The service role can read client IDs/usernames for suggestions and insert bonus entries.

The `/withdraw` page saves withdrawals with a server-owned default status of `success`. The status is not shown on the create form; entries can later be changed to `success`, `pending`, or `failed` from the table or edit dialog. Run [supabase/withdrawals.sql](supabase/withdrawals.sql) after the clients and bank tables exist.

`/withdraw-data` provides the same report controls as Deposit data, plus a status filter. Its Excel download includes every filtered row and the status column.

`/reports` shows a real daily summary for the selected range: deposit count/amount, successful withdrawal count/amount, bonus amount, Bank P&L (`deposit - withdrawal`), and Master P&L (`deposit + bonus - withdrawal`). Pending and failed withdrawals are excluded from report totals.

Bonus entries appear below the form with the same period, page-size, client filter, username search, pagination and edit controls as deposit entries. "Done by" remains server-owned and unchanged during edits.

Run this SQL once in the Supabase SQL Editor:

```sql
CREATE TABLE IF NOT EXISTS public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL CHECK (char_length(username) BETWEEN 1 AND 100),
  mobile_number text,
  remark text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (mobile_number IS NULL OR mobile_number ~ '^[0-9]{7,15}$'),
  CHECK (remark IS NULL OR char_length(remark) <= 2000)
);

CREATE UNIQUE INDEX IF NOT EXISTS clients_username_lower_key
ON public.clients (lower(username));

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE
ON public.clients TO service_role;
```

For automatic `updated_at` values, add:

```sql
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS clients_set_updated_at
ON public.clients;

CREATE TRIGGER clients_set_updated_at
BEFORE UPDATE ON public.clients
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();
```

The Add bank page includes an administrator-only paginated list. Administrators can view all bank details, copy values, edit records, toggle active/inactive status, and delete records after confirmation. Listing or changing a bank requires the service role to have the corresponding SELECT, UPDATE, and DELETE permissions on `public.bank_records`.

Grant the bank management permissions required by this page:

```sql
GRANT SELECT (
  id, short_name, bank_name, holder_name, account_number, ifsc_code,
  buy_date, start_date, end_date, vendor_name, rent, opening_balance,
  banking_username, banking_password, card_number, card_expiry,
  atm_pin, atm_cvv, upi_pin, login_pin, t_pin, created_at, "Status"
) ON public.bank_records TO service_role;

GRANT UPDATE (
  short_name, bank_name, holder_name, account_number, ifsc_code,
  buy_date, start_date, end_date, vendor_name, rent, opening_balance,
  banking_username, banking_password, card_number, card_expiry,
  atm_pin, atm_cvv, upi_pin, login_pin, t_pin, "Status"
) ON public.bank_records TO service_role;

GRANT DELETE ON public.bank_records TO service_role;
```

The original `card_last_four` schema accepted only a short card suffix. If the column is now used for a full ATM/card number, replace its old check constraint:

```sql
ALTER TABLE public.bank_records
  DROP CONSTRAINT IF EXISTS bank_records_card_number_check;

ALTER TABLE public.bank_records
  ADD CONSTRAINT bank_records_card_number_check
  CHECK (card_number IS NULL OR card_number ~ '^[0-9]{12,20}$');
```

Sessions use an HTTP-only signed cookie for up to eight hours and are verified against the Supabase `users` row on every protected API request. Changing a password or deleting the user invalidates the signed session. Login requires server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment variables.

## Vercel deployment

Configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the Vercel project's Production, Preview and Development environment settings. Never expose the service role key with a `NEXT_PUBLIC_` prefix. Build the app from the `my-app` directory:

```bash
npm run build
```

Then import the project into Vercel and redeploy after setting the variables. Enable HTTPS (Vercel does this automatically), keep the service-role key secret, and add rate limiting and a managed authentication solution before opening the app to untrusted users.
