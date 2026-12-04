-- Let saved answers to "Ask about your car" sync: add 'answers' to the kinds the records table accepts.
-- Additive only, so the version already live keeps working. Re-read the live constraint before applying.
alter table public.records drop constraint records_kind_check;
alter table public.records add constraint records_kind_check
  check (kind = any (array['vehicles','services','fuel','trips','scans','manuals','manualPages','guides','answers']));
