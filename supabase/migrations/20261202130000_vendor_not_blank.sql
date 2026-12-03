-- Reject empty and whitespace-only vendors (owner decision 2026-12-02). Since #26 the web app sends
-- null for a blank vendor. The 200-character limit (receipts_vendor_length_check) stays.
-- The CLI applies this file as one transaction: if a blank vendor is written after the backfill,
-- the check fails, everything rolls back and the migration can be re-run.

-- Blank vendors become null, confirmed receipts included: both mean "no vendor", and the lock is the
-- drafts-only update policy, which postgres bypasses. The audit trigger writes one update row per
-- converted receipt (null actor, no vendor text) and updated_at moves: both expected.
update public.receipts set vendor = null
where vendor !~ '[^[:space:]]';

alter table public.receipts
  add constraint receipts_vendor_not_blank_check
    check (vendor is null or vendor ~ '[^[:space:]]');
