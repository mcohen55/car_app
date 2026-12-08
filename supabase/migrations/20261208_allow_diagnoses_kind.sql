-- Let symptom checks ("what's that noise?") sync: add 'diagnoses' to the kinds the records table accepts.
-- Applied to the shared project 2026-12-08. Re-read the live constraint before re-applying, in case another change added kinds since.
alter table public.records drop constraint records_kind_check;
alter table public.records add constraint records_kind_check
  check (kind = any (array['vehicles','services','fuel','trips','scans','manuals','manualPages','guides','diagnoses']));
