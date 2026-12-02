-- Payment fields on receipts: allowed values, card fields only with a card method, a method before
-- confirming, locked once confirmed, the backfill and the index.
begin;
select plan(47);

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

-- The error for a named check, so each rejection below proves which check fired.
create function pg_temp.violates(c text) returns text language sql as $$
  select format('new row for relation "receipts" violates check constraint "%s"', c)
$$;
grant execute on function pg_temp.violates(text) to authenticated;

-- Backfill. Runs first, before any login, so the audit trigger sees no user (as in the owner's
-- migration on the hosted project). Drop the migration's columns, leave a confirmed receipt with no
-- method, then re-run the migration's own recorded statements. They are recorded at `supabase db
-- reset`: after editing the migration, reset before `supabase test db`.
alter table public.receipts
  drop column payment_method cascade, drop column card_last4 cascade, drop column card_brand cascade;
insert into public.receipts (id, firm_id, client_id, status, created_by, storage_path, created_at, updated_at)
values ('a0000000-0000-0000-0000-0000000000f3', 'a0000000-0000-0000-0000-000000000000',
        'a0000000-0000-0000-0000-0000000000c1', 'confirmed', 'a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f3.jpg',
        '2026-01-01', '2026-01-01');
select isnt_empty(
  $$ select 1 from supabase_migrations.schema_migrations
     where name = 'payment_fields' and cardinality(statements) > 0 $$,
  'the payment_fields migration''s statements are recorded'
);
select lives_ok(
  $$ do $do$
     declare
       s text;
     begin
       for s in
         select u.s
         from supabase_migrations.schema_migrations m, unnest(m.statements) with ordinality as u (s, n)
         where m.name = 'payment_fields'
         order by u.n
       loop
         execute s;
       end loop;
     end
     $do$ $$,
  'the migration runs over confirmed receipts with no payment method'
);
select results_eq(
  $$ select id, payment_method from public.receipts
     where id in ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-0000000000f3',
                  'a0000000-0000-0000-0000-0000000000d1')
     order by id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000d1'::uuid, null::text),
            ('a0000000-0000-0000-0000-0000000000f1', 'unknown'),
            ('a0000000-0000-0000-0000-0000000000f3', 'unknown') $$,
  'backfill: confirmed receipts with no method become unknown; drafts stay null'
);
select results_eq(
  $$ select count(*)::int from public.audit_log
     where row_id = 'a0000000-0000-0000-0000-0000000000f3' and action = 'update' and actor is null $$,
  $$ values (1) $$,
  'backfill: one audit update row per backfilled receipt, with a null actor'
);
select ok(
  (select updated_at > '2026-01-01' from public.receipts where id = 'a0000000-0000-0000-0000-0000000000f3'),
  'backfill: updated_at moves'
);
select throws_ok(
  $$ update public.receipts set payment_method = null where id = 'a0000000-0000-0000-0000-0000000000f3' $$,
  '23514', pg_temp.violates('receipts_confirmed_payment_method_check'),
  'owner: a confirmed receipt can''t lose its payment method'
);

select has_index('public', 'receipts', 'receipts_firm_id_client_id_card_last4_idx',
  array['firm_id', 'client_id', 'card_last4'], 'the archive search index on (firm_id, client_id, card_last4) exists');

-- aal1 and anon get nothing from the new columns.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1', 'aal1');
with u as (
  update public.receipts set payment_method = 'cash' where id = 'a0000000-0000-0000-0000-0000000000d2' returning 1
)
select is(count(*)::int, 0, 'aal1: setting a payment method changes nothing') from u;
reset role;
select pg_temp.login_anon();
select throws_ok(
  $$ update public.receipts set payment_method = 'cash' $$,
  '42501', null, 'anon: setting a payment method denied'
);

-- Member of firm A, aal2.
reset role;
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
with u as (
  update public.receipts set payment_method = 'cash' where id = 'b0000000-0000-0000-0000-0000000000d2' returning 1
)
select is(count(*)::int, 0, 'cross-firm: setting firm B''s payment method changes nothing') from u;

select lives_ok(
  $$ update public.receipts set payment_method = 'credit_card', card_last4 = '1234', card_brand = 'visa'
     where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  'card_last4 1234 with credit_card accepted'
);
select lives_ok(
  $$ update public.receipts set payment_method = 'debit_card', card_last4 = '1234', card_brand = 'mastercard'
     where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  'card_last4 1234 with debit_card accepted'
);
select results_eq(
  $$ select payment_method, card_last4, card_brand from public.receipts
     where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  $$ values ('debit_card', '1234', 'mastercard') $$,
  'the payment fields are saved'
);

-- card_last4 is exactly 4 ASCII digits: never a full card number.
select throws_ok(
  format('update public.receipts set payment_method = %L, card_last4 = %s where id = %L',
    'credit_card', v, 'a0000000-0000-0000-0000-0000000000d2'),
  '23514', pg_temp.violates('receipts_card_last4_check'), format('card_last4 %s rejected', d)
)
from (values
  (quote_literal('4111111111111111'), 'a 16-digit number'),
  (quote_literal('123'), '123'),
  (quote_literal('12345'), '12345'),
  (quote_literal('abcd'), 'abcd'),
  (quote_literal(' 1234'), 'with a leading space'),
  (quote_literal('12 34'), 'with an inner space'),
  ($q$E'1234\n'$q$, 'with a trailing newline'),
  (quote_literal('١٢٣٤'), 'in Arabic-Indic digits')
) as v (v, d);

-- Card fields need a card method; a null method doesn't pass (the coalesce).
select throws_ok(
  format('update public.receipts set payment_method = %L, card_last4 = %L, card_brand = null where id = %L',
    m, '1234', 'a0000000-0000-0000-0000-0000000000d2'),
  '23514', pg_temp.violates('receipts_card_last4_method_check'),
  format('card_last4 with method %s rejected', coalesce(m, 'null'))
)
from unnest(array['cash', 'check', 'other', 'unknown', null]) as m;
select throws_ok(
  format('update public.receipts set payment_method = %L, card_last4 = null, card_brand = %L where id = %L',
    m, 'visa', 'a0000000-0000-0000-0000-0000000000d2'),
  '23514', pg_temp.violates('receipts_card_brand_method_check'),
  format('card_brand with method %s rejected', coalesce(m, 'null'))
)
from unnest(array['cash', 'check', 'other', 'unknown', null]) as m;

-- Only the listed values.
select throws_ok(
  format('update public.receipts set payment_method = %L, card_last4 = null, card_brand = null where id = %L',
    m, 'a0000000-0000-0000-0000-0000000000d2'),
  '23514', pg_temp.violates('receipts_payment_method_check'), format('payment_method %L rejected', m)
)
from unnest(array['card', 'CASH', '']) as m;
select throws_ok(
  format('update public.receipts set payment_method = %L, card_brand = %L where id = %L',
    'credit_card', b, 'a0000000-0000-0000-0000-0000000000d2'),
  '23514', pg_temp.violates('receipts_card_brand_check'), format('card_brand %L rejected', b)
)
from unnest(array['jcb', 'VISA', '']) as b;

-- A draft may have no method; confirming needs one. d1 has its photo, so only the check stops it.
select lives_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000d3', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d3.jpg') $$,
  'inserting a draft with no payment method works'
);
select lives_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path, payment_method, card_last4, card_brand)
     values ('a0000000-0000-0000-0000-0000000000d5', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d5.jpg',
             'credit_card', '1234', 'visa') $$,
  'inserting a draft with its payment fields set works (OCR prefill)'
);
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path, payment_method, card_last4)
     values ('a0000000-0000-0000-0000-0000000000d6', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d6.jpg',
             'credit_card', '4111111111111111') $$,
  '23514', pg_temp.violates('receipts_card_last4_check'), 'inserting a full card number rejected'
);
select throws_ok(
  $$ update public.receipts set status = 'confirmed' where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  '23514', pg_temp.violates('receipts_confirmed_payment_method_check'),
  'confirming a receipt with a null payment method rejected'
);
select lives_ok(
  $$ update public.receipts set payment_method = 'credit_card', card_last4 = '1234', card_brand = 'amex',
       status = 'confirmed'
     where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  'confirming with a payment method works'
);

-- A confirmed receipt's payment fields are locked.
with u as (
  update public.receipts set payment_method = 'cash', card_last4 = null, card_brand = null
  where id = 'a0000000-0000-0000-0000-0000000000d1' returning 1
)
select is(count(*)::int, 0, 'a confirmed receipt''s payment_method can''t be updated') from u;
with u as (
  update public.receipts set card_last4 = '5678' where id = 'a0000000-0000-0000-0000-0000000000d1' returning 1
)
select is(count(*)::int, 0, 'a confirmed receipt''s card_last4 can''t be updated') from u;
with u as (
  update public.receipts set card_brand = 'discover' where id = 'a0000000-0000-0000-0000-0000000000d1' returning 1
)
select is(count(*)::int, 0, 'a confirmed receipt''s card_brand can''t be updated') from u;

-- Checked as the owner: the locked and cross-firm rows are unchanged.
reset role;
select results_eq(
  $$ select payment_method, card_last4, card_brand from public.receipts
     where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  $$ values ('credit_card', '1234', 'amex') $$,
  'the confirmed receipt kept its payment fields'
);
select is_empty(
  $$ select 1 from public.receipts
     where firm_id = 'b0000000-0000-0000-0000-000000000000' and payment_method is not null $$,
  'firm B''s receipts are unchanged'
);

select * from finish();
rollback;
