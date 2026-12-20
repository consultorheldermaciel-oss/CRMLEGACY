-- Google Calendar integration (one-way, read-only sync): each consultor
-- connects their own Google account once; a periodic Edge Function then
-- pulls their calendar events in as "drafts" — not yet real Appointment
-- rows, since a raw Google event has no notion of abordagem/fechamento/
-- wants_manager/anamnese etc. A draft only becomes a real appointment once
-- someone (consultor or líder) taps it and picks a type, which inserts it
-- through the normal createAppointment path and removes the draft.

create table public.google_calendar_connections (
  id uuid primary key default gen_random_uuid(),
  consultant_id uuid not null unique references public.profiles (id) on delete cascade,
  -- Long-lived Google OAuth refresh token — never selected from the client;
  -- CrmContext only ever queries the other columns explicitly.
  refresh_token text not null,
  google_calendar_id text not null default 'primary',
  sync_token text,
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.google_calendar_connections enable row level security;

-- Select is scoped to "manages" so a líder can see at a glance which
-- consultores are connected (for the "pra classificar" badge), but writes
-- are service-role only (the OAuth callback / sync functions) except the
-- consultor disconnecting their own.
create policy "gcal_connections_select" on public.google_calendar_connections for select
  using (public.manages(consultant_id));
create policy "gcal_connections_delete_self" on public.google_calendar_connections for delete
  using (consultant_id = auth.uid());

create table public.google_calendar_drafts (
  id uuid primary key default gen_random_uuid(),
  consultant_id uuid not null references public.profiles (id) on delete cascade,
  google_event_id text not null,
  summary text,
  description text,
  date date not null,
  time text not null,
  duration numeric not null default 1,
  created_at timestamptz not null default now(),
  unique (consultant_id, google_event_id)
);
create index gcal_drafts_consultant_idx on public.google_calendar_drafts (consultant_id);

alter table public.google_calendar_drafts enable row level security;

-- Classifying a draft means: create the real Appointment (existing
-- createAppointment path, checked by appointments' own RLS), then delete
-- the draft — so drafts only ever need select + delete from the client,
-- never insert/update (those are the sync function's job, via service role).
create policy "gcal_drafts_select" on public.google_calendar_drafts for select
  using (public.manages(consultant_id));
create policy "gcal_drafts_delete" on public.google_calendar_drafts for delete
  using (public.manages(consultant_id));
