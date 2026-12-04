-- Let repair guides sync: add 'guides' to the kinds the records table accepts.
-- Re-read the live constraint before applying, in case another change added kinds since.
alter table public.records drop constraint records_kind_check;
alter table public.records add constraint records_kind_check
  check (kind = any (array['vehicles','services','fuel','trips','scans','manuals','manualPages','guides']));
