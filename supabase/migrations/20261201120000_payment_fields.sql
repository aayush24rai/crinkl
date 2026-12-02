-- Payment fields on receipts (owner decision 2026-12-01).
-- Source of truth: docs/tasks/2026-11-29-pilot-contracts.md, "Payment fields".

-- A check passes when its expression is NULL, so the card checks coalesce a null method to false:
-- otherwise a card field with no method would be accepted. Never a full card number: last 4 only.
alter table public.receipts
  add column payment_method text,
  add column card_last4 text,
  add column card_brand text,
  add constraint receipts_payment_method_check
    check (payment_method in ('cash', 'credit_card', 'debit_card', 'check', 'other', 'unknown')),
  add constraint receipts_card_last4_check
    check (card_last4 ~ '^[0-9]{4}$'),
  add constraint receipts_card_last4_method_check
    check (card_last4 is null or coalesce(payment_method in ('credit_card', 'debit_card'), false)),
  add constraint receipts_card_brand_check
    check (card_brand in ('visa', 'mastercard', 'amex', 'discover')),
  add constraint receipts_card_brand_method_check
    check (card_brand is null or coalesce(payment_method in ('credit_card', 'debit_card'), false));

-- Existing confirmed receipts get 'unknown' before the confirm check below. As postgres, the audit
-- trigger writes one update row per receipt (null actor) and updated_at moves: both expected.
update public.receipts set payment_method = 'unknown'
where status = 'confirmed' and payment_method is null;

-- A receipt can't be confirmed while payment_method is null.
alter table public.receipts
  add constraint receipts_confirmed_payment_method_check
    check (status = 'draft' or payment_method is not null);

-- Archive search by card.
create index receipts_firm_id_client_id_card_last4_idx
  on public.receipts (firm_id, client_id, card_last4);

-- Column grants. Confirmed receipts stay locked: the update policy allows only drafts.
grant insert (payment_method, card_last4, card_brand), update (payment_method, card_last4, card_brand)
  on public.receipts to authenticated;
