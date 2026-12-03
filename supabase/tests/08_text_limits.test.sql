-- Text length limits: names need a non-whitespace character and at most 200 characters (raw length);
-- vendor is at most 200 characters, with null and '' allowed.
begin;
select plan(27);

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

-- The error for a named check on a table, so each rejection below proves which check fired.
create function pg_temp.violates(t text, c text) returns text language sql as $$
  select format('new row for relation "%s" violates check constraint "%s"', t, c)
$$;
grant execute on function pg_temp.violates(text, text) to authenticated;

select results_eq(
  $$ select (n.nspname || '.' || c.relname)::text collate "default", k.conname::text collate "default"
     from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
     where k.conname in ('firms_name_length_check', 'clients_name_length_check', 'receipts_vendor_length_check')
     order by k.conname $$,
  $$ values ('public.clients', 'clients_name_length_check'), ('public.firms', 'firms_name_length_check'),
            ('public.receipts', 'receipts_vendor_length_check') $$,
  'the three length checks exist on the right tables'
);

-- firms.name, as postgres: authenticated can't write firms.
select lives_ok(
  format('update public.firms set name = %L where id = %L', repeat('f', 200), 'a0000000-0000-0000-0000-000000000000'),
  'firms.name: 200 characters accepted'
);
select results_eq(
  $$ select char_length(name) from public.firms where id = 'a0000000-0000-0000-0000-000000000000' $$,
  $$ values (200) $$,
  'the 200-character firm name is saved'
);
select throws_ok(
  format('insert into public.firms (name) values (%s)', v),
  '23514', pg_temp.violates('firms', 'firms_name_length_check'), format('firms.name: %s rejected', d)
)
from (values
  (quote_literal(repeat('f', 201)), '201 characters'),
  (quote_literal(''), 'empty'),
  (quote_literal('   '), 'spaces only'),
  ($q$E'\t\n'$q$, 'tab and newline only')
) as v (v, d);

-- clients.name, as an aal2 member of firm A.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select lives_ok(
  format('insert into public.clients (firm_id, name) values (%L, %L)',
    'a0000000-0000-0000-0000-000000000000', repeat('c', 200)),
  'clients.name: 200 characters accepted on insert'
);
select lives_ok(
  format('insert into public.clients (firm_id, name) values (%L, %L)',
    'a0000000-0000-0000-0000-000000000000', repeat('é', 200)),
  'clients.name: 200 multibyte characters (400 bytes) accepted: the limit counts characters'
);
select results_eq(
  $$ select char_length(name), octet_length(name) from public.clients where name like 'é%' $$,
  $$ values (200, 400) $$,
  'the multibyte name is saved as 200 characters in 400 bytes'
);
select lives_ok(
  format('update public.clients set name = %L where id = %L', repeat('c', 200), 'a0000000-0000-0000-0000-0000000000c1'),
  'clients.name: 200 characters accepted on update'
);
select throws_ok(
  format('insert into public.clients (firm_id, name) values (%L, %s)', 'a0000000-0000-0000-0000-000000000000', v),
  '23514', pg_temp.violates('clients', 'clients_name_length_check'), format('clients.name: %s rejected on insert', d)
)
from (values
  (quote_literal(repeat('c', 201)), '201 characters'),
  (quote_literal('Test Client' || repeat(' ', 190)), 'a short name padded with spaces to 201 characters'),
  (quote_literal(''), 'empty'),
  (quote_literal('   '), 'spaces only'),
  ($q$E'\t\n'$q$, 'tab and newline only')
) as v (v, d);
select throws_ok(
  format('update public.clients set name = %L where id = %L', v, 'a0000000-0000-0000-0000-0000000000c1'),
  '23514', pg_temp.violates('clients', 'clients_name_length_check'), format('clients.name: %s rejected on update', d)
)
from (values (repeat('c', 201), '201 characters'), ('', 'empty')) as v (v, d);

-- receipts.vendor, as an aal2 member of firm A, on drafts.
select lives_ok(
  format($f$insert into public.receipts (id, firm_id, client_id, vendor, storage_path) values (%1$L, %2$L, %3$L, %4$L, %2$L || '/' || %3$L || '/' || %1$L || '.jpg')$f$,
    'a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-000000000000',
    'a0000000-0000-0000-0000-0000000000c1', repeat('v', 200)),
  'receipts.vendor: 200 characters accepted on insert'
);
select throws_ok(
  format($f$insert into public.receipts (id, firm_id, client_id, vendor, storage_path) values (%1$L, %2$L, %3$L, %4$L, %2$L || '/' || %3$L || '/' || %1$L || '.jpg')$f$,
    'a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-000000000000',
    'a0000000-0000-0000-0000-0000000000c1', repeat('v', 201)),
  '23514', pg_temp.violates('receipts', 'receipts_vendor_length_check'),
  'receipts.vendor: 201 characters rejected on insert'
);
select lives_ok(
  format('update public.receipts set vendor = %L where id = %L', repeat('v', 200), 'a0000000-0000-0000-0000-0000000000d2'),
  'receipts.vendor: 200 characters accepted on update'
);
select throws_ok(
  format('update public.receipts set vendor = %L where id = %L', repeat('v', 201), 'a0000000-0000-0000-0000-0000000000d2'),
  '23514', pg_temp.violates('receipts', 'receipts_vendor_length_check'),
  'receipts.vendor: 201 characters rejected on update'
);
select lives_ok(
  $$ update public.receipts set vendor = '' where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  'receipts.vendor: empty accepted (blank vendor allowed for now)'
);
select results_eq(
  $$ select vendor from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  $$ values ('') $$,
  'the empty vendor is saved'
);
select lives_ok(
  $$ update public.receipts set vendor = null where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  'receipts.vendor: null accepted'
);
select results_eq(
  $$ select id::text, char_length(vendor) from public.receipts
     where id in ('a0000000-0000-0000-0000-0000000000d2', 'a0000000-0000-0000-0000-0000000000e1') order by id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000d2', null::int), ('a0000000-0000-0000-0000-0000000000e1', 200) $$,
  'the null vendor and the 200-character vendor are saved'
);
select results_eq(
  $$ select char_length(name) from public.clients where id = 'a0000000-0000-0000-0000-0000000000c1' $$,
  $$ values (200) $$,
  'the 200-character client name is saved'
);

select * from finish();
rollback;
