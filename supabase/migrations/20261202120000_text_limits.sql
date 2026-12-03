-- Text length limits (owner decision 2026-12-02; closes the #10 review gap).
-- Names need a non-whitespace character and at most 200 characters, counting any padding.
-- Vendor is at most 200 characters; null and '' stay allowed for drafts.

-- Fail clearly if existing rows break a limit. Counts only: never a name or vendor in the error.
do $$
declare
  bad_firms bigint;
  bad_clients bigint;
  bad_vendors bigint;
begin
  select count(*) into bad_firms from public.firms
  where name !~ '[^[:space:]]' or char_length(name) > 200;
  select count(*) into bad_clients from public.clients
  where name !~ '[^[:space:]]' or char_length(name) > 200;
  select count(*) into bad_vendors from public.receipts
  where char_length(vendor) > 200;
  if bad_firms + bad_clients + bad_vendors > 0 then
    raise exception 'text limits: % firms.name, % clients.name and % receipts.vendor rows break the new checks',
      bad_firms, bad_clients, bad_vendors
      using hint = 'Fix those rows first (names: a non-whitespace character and at most 200 characters; vendor: at most 200).';
  end if;
end;
$$;

alter table public.firms
  add constraint firms_name_length_check
    check (name ~ '[^[:space:]]' and char_length(name) <= 200);

alter table public.clients
  add constraint clients_name_length_check
    check (name ~ '[^[:space:]]' and char_length(name) <= 200);

alter table public.receipts
  add constraint receipts_vendor_length_check
    check (char_length(vendor) <= 200);
