-- Pilot schema (ADR 0015). Source of truth: docs/tasks/2026-11-29-pilot-contracts.md.
-- Tables, grants, RLS, the receipts bucket and its storage policies, and the audit trigger.

-- Function privileges: nothing new is executable by public or anon unless granted.
revoke execute on all functions in schema public from public, anon;
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon;

-- Not exposed through the Data API (supabase/config.toml: [api] schemas = ["public"]).
create schema private;
revoke all on schema private from public;

-- Tables -----------------------------------------------------------------------------------

create table public.firms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.firm_members (
  firm_id uuid not null references public.firms (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (firm_id, user_id)
);
create index firm_members_user_id_idx on public.firm_members (user_id);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references public.firms (id),
  name text not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, firm_id)
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null,
  client_id uuid not null,
  vendor text,
  receipt_date date,
  total_cents bigint check (total_cents >= 0),
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  storage_path text not null unique,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, firm_id) references public.clients (id, firm_id),
  constraint receipts_storage_path_check
    check (storage_path = firm_id::text || '/' || client_id::text || '/' || id::text || '.jpg')
);
create index receipts_client_id_firm_id_idx on public.receipts (client_id, firm_id);

-- Append-only. Never holds receipt text, amounts or vendor names.
create table public.audit_log (
  id bigint generated always as identity primary key,
  firm_id uuid not null,
  actor uuid,
  table_name text not null,
  row_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  at timestamptz not null default now()
);

-- Triggers ---------------------------------------------------------------------------------

create function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger receipts_set_updated_at
before update on public.receipts
for each row execute function private.set_updated_at();

-- Security definer: it writes audit rows the caller can't. (The other one is the confirmed-photo lock below.)
create function private.audit_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if tg_op = 'DELETE' then
    r := old;
  else
    r := new;
  end if;
  insert into public.audit_log (firm_id, actor, table_name, row_id, action)
  values (r.firm_id, auth.uid(), tg_table_name, r.id, lower(tg_op));
  return null;
end;
$$;
alter function private.audit_write() owner to postgres;

create trigger clients_audit
after insert or update or delete on public.clients
for each row execute function private.audit_write();

create trigger receipts_audit
after insert or update or delete on public.receipts
for each row execute function private.audit_write();

revoke execute on function private.set_updated_at() from public, anon, authenticated;
revoke execute on function private.audit_write() from public, anon, authenticated;

-- Grants: revoke everything first, then grant exactly the contract's list ------------------

revoke all on public.firms, public.firm_members, public.clients, public.receipts, public.audit_log
  from anon, authenticated;
revoke all on sequence public.audit_log_id_seq from anon, authenticated;

grant select on public.firms to authenticated;
grant select on public.firm_members to authenticated;
grant select, insert (id, firm_id, name), update (name) on public.clients to authenticated;
grant select,
  insert (id, firm_id, client_id, vendor, receipt_date, total_cents, status, storage_path),
  update (vendor, receipt_date, total_cents, status),
  delete
  on public.receipts to authenticated;

-- Row-level security -----------------------------------------------------------------------

alter table public.firms enable row level security;
alter table public.firm_members enable row level security;
alter table public.clients enable row level security;
alter table public.receipts enable row level security;
alter table public.audit_log enable row level security;

create policy firms_select on public.firms
for select to authenticated
using (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
);

create policy firm_members_select on public.firm_members
for select to authenticated
using (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and user_id = (select auth.uid())
);

create policy clients_select on public.clients
for select to authenticated
using (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
);

create policy clients_insert on public.clients
for insert to authenticated
with check (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
  and created_by = (select auth.uid())
);

create policy clients_update on public.clients
for update to authenticated
using (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
)
with check (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
);

create policy receipts_select on public.receipts
for select to authenticated
using (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
);

create policy receipts_insert on public.receipts
for insert to authenticated
with check (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
  and created_by = (select auth.uid())
  and status = 'draft'
);

-- A receipt can be confirmed only once its photo exists. Confirmed receipts are locked.
create policy receipts_update on public.receipts
for update to authenticated
using (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
  and status = 'draft'
)
with check (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
  and (
    status = 'draft'
    or exists (
      select 1 from storage.objects o
      where o.bucket_id = 'receipts' and o.name = receipts.storage_path
        and o.archived_at is null and not o.is_delete_marker
    )
  )
);

-- Photo first, then row.
create policy receipts_delete on public.receipts
for delete to authenticated
using (
  (select auth.jwt() ->> 'aal') = 'aal2'
  and firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
  and status = 'draft'
  and not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'receipts' and o.name = receipts.storage_path
      and o.archived_at is null and not o.is_delete_marker
  )
);

-- audit_log: no policies. The owner reads it in the dashboard.

-- Storage ----------------------------------------------------------------------------------

-- Versioning stays off: with it on, a deleted photo leaves archived rows and delete markers behind.
insert into storage.buckets (id, name, public, allowed_mime_types, file_size_limit, versioning_status)
values ('receipts', 'receipts', false, array['image/jpeg'], 2097152, 'DISABLED');

-- Path segments are compared as text, never cast to uuid. Always objects.name, never a bare name.
create policy receipts_objects_select on storage.objects
for select to authenticated
using (
  bucket_id = 'receipts'
  and (select auth.jwt() ->> 'aal') = 'aal2'
  and (storage.foldername(objects.name))[1] in (
    select firm_id::text from public.firm_members where user_id = (select auth.uid())
  )
  and exists (
    select 1 from public.clients c
    where c.firm_id::text = (storage.foldername(objects.name))[1]
      and c.id::text = (storage.foldername(objects.name))[2]
  )
);

-- Upload only to your own draft receipt's path. No update policy, so signed-in users can't overwrite
-- or upsert; the Storage API's own writes are covered by the confirmed-photo lock trigger below.
create policy receipts_objects_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'receipts'
  and (select auth.jwt() ->> 'aal') = 'aal2'
  and exists (
    select 1 from public.receipts r
    where r.storage_path = objects.name
      and r.status = 'draft'
      and r.created_by = (select auth.uid())
      and r.firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
  )
);

create policy receipts_objects_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'receipts'
  and (select auth.jwt() ->> 'aal') = 'aal2'
  and exists (
    select 1 from public.receipts r
    where r.storage_path = objects.name
      and r.status = 'draft'
      and r.firm_id in (select firm_id from public.firm_members where user_id = (select auth.uid()))
  )
);

-- A confirmed receipt's photo is locked for every role. RLS can't do this alone: the Storage API
-- checks an upsert against RLS before the photo exists, then writes later as service_role (which
-- bypasses RLS), for example through a signed upload URL. Departs from the pilot contract (owner
-- decision, 2026-11-29): a second security definer function, because service_role can't read
-- public.receipts. Drafts are untouched, so uploads and draft photo replacement still work.
create function private.block_confirmed_photo_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.receipts r
    where r.storage_path in (old.name, new.name) and r.status = 'confirmed'
  ) then
    raise exception 'the photo of a confirmed receipt is locked' using errcode = '42501';
  end if;
  return new;
end;
$$;
alter function private.block_confirmed_photo_update() owner to postgres;
revoke execute on function private.block_confirmed_photo_update() from public, anon, authenticated;

create trigger receipts_lock_confirmed_photo
before update on storage.objects
for each row
when (old.bucket_id = 'receipts' or new.bucket_id = 'receipts')
execute function private.block_confirmed_photo_update();
