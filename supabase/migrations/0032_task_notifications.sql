-- Cutucão tasks (manual or auto-generated — migration 0021/0029) only ever
-- showed up inside the app's own Lembretes screen, with no push/WhatsApp
-- alert at all. `notified` is a one-shot flag the per-minute cron
-- (send-appointment-reminders) uses to alert the assigned consultor once,
-- the same pattern as appointments.manager_notified and
-- weekly_self_reports.manager_notified.
alter table public.tasks add column notified boolean not null default false;

-- Backfill: existing tasks shouldn't retroactively blast everyone the next
-- time the cron runs — only tasks created from now on.
update public.tasks set notified = true;
