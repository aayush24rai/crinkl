-- receipts.confirmed_at and a receipt_date range (owner decision 2026-12-08; follow-ups from #39).
-- Spec: docs/tasks/2026-12-08-api-confirmed-at.md.

-- confirmed_at: when the receipt was confirmed, null for drafts. Only the trigger below sets it:
-- there is no insert or update grant, and the table-level select grant lets members read it.
alter table public.receipts add column confirmed_at timestamptz;

-- Backfill existing confirmed receipts. The values are approximate. Staff can't change a confirmed
-- receipt, so its last audit update with a non-null actor is the confirmation; that row's `at` is the
-- transaction time of the confirm. Without such a row, updated_at is used: the last change to the
-- row, which the payment-fields (2026-12-01) and blank-vendor (2026-12-02) backfills moved on some
-- confirmed rows. A receipt the owner set back to draft and confirmed again in the dashboard gets
-- the earlier staff confirm. The updated_at trigger is off for this one statement, so updated_at
-- doesn't move again. The audit trigger stays on: one update row per backfilled receipt, with a null
-- actor.
alter table public.receipts disable trigger receipts_set_updated_at;
update public.receipts r
set confirmed_at = coalesce(
  (select max(a.at) from public.audit_log a
   where a.table_name = 'receipts' and a.row_id = r.id and a.action = 'update' and a.actor is not null),
  r.updated_at
)
where r.status = 'confirmed';
alter table public.receipts enable trigger receipts_set_updated_at;

alter table public.receipts
  add constraint receipts_confirmed_at_check
    check ((status = 'confirmed') = (confirmed_at is not null));

-- Set when a receipt becomes confirmed, kept while it stays confirmed (for every role, postgres
-- included), cleared if the owner sets it back to draft. Any value a caller sends is overridden.
create function private.set_confirmed_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status = 'draft' then
    new.confirmed_at := null;
  elsif tg_op = 'INSERT' or old.status = 'draft' then
    new.confirmed_at := now();
  else
    new.confirmed_at := old.confirmed_at;
  end if;
  return new;
end;
$$;
revoke execute on function private.set_confirmed_at() from public, anon, authenticated;

create trigger receipts_set_confirmed_at
before insert or update on public.receipts
for each row execute function private.set_confirmed_at();

-- receipt_date, when set, is between 2000-01-01 and UTC today plus 1 day, checked when it is
-- written. A trigger, not a check constraint: Postgres assumes check expressions are immutable and
-- re-checks them on restore and validation, and current_date follows the session time zone, which a
-- client can set. UTC today plus 1 day is at least local today in every time zone (UTC-12 to UTC+14).
-- Existing rows are never re-checked: only an insert, or an update that changes receipt_date. The
-- bound moves with now(), so a date allowed when written stays allowed. The error holds no row data.
create function private.check_receipt_date()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.receipt_date is not null
     and (tg_op = 'INSERT' or new.receipt_date is distinct from old.receipt_date)
     and (new.receipt_date < date '2000-01-01'
          or new.receipt_date > (now() at time zone 'UTC')::date + 1) then
    raise exception 'receipt_date must be between 2000-01-01 and tomorrow (UTC)'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_receipt_date() from public, anon, authenticated;

create trigger receipts_check_receipt_date
before insert or update of receipt_date on public.receipts
for each row execute function private.check_receipt_date();
