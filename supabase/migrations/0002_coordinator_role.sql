-- Participant Journey: new staff role "منسق" (coordinator).
-- Run this on its own, before 0003 (Postgres can't use a new enum value in the same transaction).
alter type user_role add value if not exists 'coordinator';
