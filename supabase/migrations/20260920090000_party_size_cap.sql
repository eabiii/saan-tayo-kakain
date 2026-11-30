-- The Party size is capped at 10, matching the join cap.
alter table sessions drop constraint sessions_expected_size_check;
alter table sessions add constraint sessions_expected_size_check
  check (expected_size between 1 and 10);
