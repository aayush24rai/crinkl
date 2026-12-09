-- receipt_date range: when set, between 2000-01-01 and UTC today plus 1 day, checked when written by
-- a trigger whatever the session time zone; existing rows are not re-checked.
begin;
select plan(24);

-- Synthetic fixtures. Every file in supabase/tests repeats this block: each runs in its own transaction.
--   Firm A  a0000000-0000-0000-0000-000000000000: users a1, a2; client A c1
--     receipts: d1 draft by a1 with photo, d2 draft by a1 without photo,
--               d4 draft by a2 without photo, f1 confirmed (cash) by a1 with photo
--   Firm B  b0000000-0000-0000-0000-000000000000: user b1; client B c1
--     receipts: d1 draft with photo, d2 draft without photo
--   User e0 is signed in but has no firm_members row yet (onboarding, before step 4).
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a1@example.test'),
  ('a0000000-0000-0000-0000-0000000000a2', 'a2@example.test'),
  ('b0000000-0000-0000-0000-0000000000b1', 'b1@example.test'),
  ('e0000000-0000-0000-0000-000000000000', 'nofirm@example.test');
insert into public.firms (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Test Firm A'),
  ('b0000000-0000-0000-0000-000000000000', 'Test Firm B');
insert into public.firm_members (firm_id, user_id) values
  ('a0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000a1'),
  ('a0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000a2'),
  ('b0000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-0000000000b1');
insert into public.clients (id, firm_id, name, created_by) values
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-000000000000', 'Test Client A',
   'a0000000-0000-0000-0000-0000000000a1'),
  ('b0000000-0000-0000-0000-0000000000c1', 'b0000000-0000-0000-0000-000000000000', 'Test Client B',
   'b0000000-0000-0000-0000-0000000000b1');
insert into public.receipts (id, firm_id, client_id, status, payment_method, created_by, storage_path,
                             created_at, updated_at)
select r.id, r.firm_id, r.client_id, r.status, case when r.status = 'confirmed' then 'cash' end, r.created_by,
       r.firm_id || '/' || r.client_id || '/' || r.id || '.jpg', '2026-01-01', '2026-01-01'
from (values
  ('a0000000-0000-0000-0000-0000000000d1'::uuid, 'a0000000-0000-0000-0000-000000000000'::uuid,
   'a0000000-0000-0000-0000-0000000000c1'::uuid, 'draft', 'a0000000-0000-0000-0000-0000000000a1'::uuid),
  ('a0000000-0000-0000-0000-0000000000d2', 'a0000000-0000-0000-0000-000000000000',
   'a0000000-0000-0000-0000-0000000000c1', 'draft', 'a0000000-0000-0000-0000-0000000000a1'),
  ('a0000000-0000-0000-0000-0000000000d4', 'a0000000-0000-0000-0000-000000000000',
   'a0000000-0000-0000-0000-0000000000c1', 'draft', 'a0000000-0000-0000-0000-0000000000a2'),
  ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-000000000000',
   'a0000000-0000-0000-0000-0000000000c1', 'confirmed', 'a0000000-0000-0000-0000-0000000000a1'),
  ('b0000000-0000-0000-0000-0000000000d1', 'b0000000-0000-0000-0000-000000000000',
   'b0000000-0000-0000-0000-0000000000c1', 'draft', 'b0000000-0000-0000-0000-0000000000b1'),
  ('b0000000-0000-0000-0000-0000000000d2', 'b0000000-0000-0000-0000-000000000000',
   'b0000000-0000-0000-0000-0000000000c1', 'draft', 'b0000000-0000-0000-0000-0000000000b1')
) as r (id, firm_id, client_id, status, created_by);
insert into storage.objects (bucket_id, name)
select 'receipts', storage_path from public.receipts
where id in ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000f1',
             'b0000000-0000-0000-0000-0000000000d1');

-- Call these as postgres (run `reset role` first). They act as a signed-in user or as anon.
create function pg_temp.login(uid uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  perform set_config('role', 'anon', true);
end;
$$;
-- End of shared fixtures.

-- The trigger's error message.
create function pg_temp.out_of_range() returns text language sql as $$
  select 'receipt_date must be between 2000-01-01 and tomorrow (UTC)'::text
$$;
grant execute on function pg_temp.out_of_range() to authenticated;

-- Insert a draft for firm A's client as the signed-in user, with receipt_date given as an SQL expression.
create function pg_temp.insert_draft(id uuid, date_sql text) returns text language sql as $$
  select format($f$insert into public.receipts (id, firm_id, client_id, receipt_date, storage_path) values (%1$L, %2$L, %3$L, %4$s, %2$L || '/' || %3$L || '/' || %1$L || '.jpg')$f$,
    id, 'a0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000c1', date_sql)
$$;
grant execute on function pg_temp.insert_draft(uuid, text) to authenticated;

-- Set firm A's draft d2's receipt_date to an SQL expression.
create function pg_temp.set_d2(date_sql text) returns text language sql as $$
  select format('update public.receipts set receipt_date = %s where id = %L', date_sql,
    'a0000000-0000-0000-0000-0000000000d2')
$$;
grant execute on function pg_temp.set_d2(text) to authenticated;

select has_trigger('public', 'receipts', 'receipts_check_receipt_date', 'the receipt_date range trigger exists');
select is(
  (select prosecdef from pg_proc where oid = 'private.check_receipt_date()'::regprocedure), false,
  'private.check_receipt_date() is security invoker'
);
select is_empty(
  $$ select conname from pg_constraint
     where conrelid = 'public.receipts'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ~* 'current_date|current_timestamp|now\(' $$,
  'no check constraint on receipts depends on the current date'
);

-- An existing out-of-range date, written before the trigger existed (triggers off for this setup).
alter table public.receipts disable trigger receipts_check_receipt_date;
update public.receipts set receipt_date = '1999-01-01' where id = 'a0000000-0000-0000-0000-0000000000d1';
alter table public.receipts enable trigger receipts_check_receipt_date;

-- As an aal2 member of firm A, on drafts.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select throws_ok(
  pg_temp.insert_draft('a0000000-0000-0000-0000-0000000000e9', v), '23514', pg_temp.out_of_range(),
  format('insert: %s rejected', d)
)
from (values
  ($$date '1999-12-31'$$, '1999-12-31'),
  ($$(now() at time zone 'UTC')::date + 2$$, 'UTC today + 2')
) as v (v, d);
select lives_ok(pg_temp.insert_draft(i, v), format('insert: %s accepted', d))
from (values
  ('a0000000-0000-0000-0000-0000000000e1'::uuid, $$date '2000-01-01'$$, '2000-01-01'),
  ('a0000000-0000-0000-0000-0000000000e2', $$(now() at time zone 'UTC')::date + 1$$, 'UTC today + 1'),
  ('a0000000-0000-0000-0000-0000000000e3', 'null', 'null')
) as v (i, v, d);
select results_eq(
  $$ select id::text, receipt_date from public.receipts
     where id in ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000e2',
                  'a0000000-0000-0000-0000-0000000000e3') order by id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000e1', date '2000-01-01'),
            ('a0000000-0000-0000-0000-0000000000e2', (now() at time zone 'UTC')::date + 1),
            ('a0000000-0000-0000-0000-0000000000e3', null) $$,
  'the accepted dates are saved'
);
select throws_ok(pg_temp.set_d2(v), '23514', pg_temp.out_of_range(), format('update: %s rejected', d))
from (values
  ($$date '1999-12-31'$$, '1999-12-31'),
  ($$(now() at time zone 'UTC')::date + 2$$, 'UTC today + 2')
) as v (v, d);
select lives_ok(pg_temp.set_d2(v), format('update: %s accepted', d))
from (values
  ($$date '2000-01-01'$$, '2000-01-01'),
  ($$(now() at time zone 'UTC')::date + 1$$, 'UTC today + 1'),
  ('null', 'null')
) as v (v, d);

-- The bound is UTC's, whatever time zone the session (or a PostgREST Prefer header) sets. d2's date
-- is cleared first each time, so every accepted write is a change the trigger checks.
set local timezone = 'Pacific/Kiritimati';
update public.receipts set receipt_date = null where id = 'a0000000-0000-0000-0000-0000000000d2';
select lives_ok(pg_temp.set_d2($$(now() at time zone 'UTC')::date + 1$$), 'UTC+14 session: UTC today + 1 accepted');
select throws_ok(pg_temp.set_d2($$(now() at time zone 'UTC')::date + 2$$), '23514', pg_temp.out_of_range(),
  'UTC+14 session: UTC today + 2 rejected');
set local timezone = 'Etc/GMT+12';
update public.receipts set receipt_date = null where id = 'a0000000-0000-0000-0000-0000000000d2';
select lives_ok(pg_temp.set_d2($$(now() at time zone 'UTC')::date + 1$$), 'UTC-12 session: UTC today + 1 accepted');
select throws_ok(pg_temp.set_d2($$(now() at time zone 'UTC')::date + 2$$), '23514', pg_temp.out_of_range(),
  'UTC-12 session: UTC today + 2 rejected');
reset timezone;

-- An existing out-of-range date is not re-checked until it changes.
select lives_ok(
  $$ update public.receipts set vendor = 'Test Vendor', receipt_date = '1999-01-01'
     where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  'existing row: an edit that keeps its out-of-range date is accepted'
);
select throws_ok(
  $$ update public.receipts set receipt_date = '1998-06-01' where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  '23514', pg_temp.out_of_range(), 'existing row: changing it to another out-of-range date rejected'
);
select lives_ok(
  $$ update public.receipts set payment_method = 'cash', status = 'confirmed'
     where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  'existing row: it can still be confirmed'
);
select results_eq(
  $$ select status, receipt_date from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  $$ values ('confirmed', date '1999-01-01') $$,
  'existing row: confirmed, date unchanged'
);

-- The range applies to postgres (the owner in the dashboard) too.
reset role;
select set_config('request.jwt.claims', '', true);
select throws_ok(pg_temp.set_d2($$date '1999-12-31'$$), '23514', pg_temp.out_of_range(), 'owner: 1999-12-31 rejected');
select throws_ok(
  $$ update public.receipts set receipt_date = (now() at time zone 'UTC')::date + 2
     where id = 'a0000000-0000-0000-0000-0000000000f1' $$,
  '23514', pg_temp.out_of_range(), 'owner: UTC today + 2 rejected on a confirmed receipt'
);

select * from finish();
rollback;
