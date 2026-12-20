// Edge Function: google-calendar-sync
// Runs on a schedule (Cron Job, every ~10-15 minutes) and pulls each
// connected consultor's Google Calendar events in as "drafts" — raw events
// waiting for someone to tap them and pick a type (abordagem/fechamento/
// etc.), since Google has no concept of that. One-way, read-only: never
// writes anything back to Google.
// Deploy: paste into Supabase Dashboard → Edge Functions → google-calendar-sync
//
// Secrets: same GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET as the OAuth
// functions, plus CRON_SECRET (same one used by send-appointment-reminders
// — set it as the x-cron-secret header when creating this function's Cron
// Job too).
import { createClient } from 'jsr:@supabase/supabase-js@2'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

interface GoogleEvent {
  id: string
  status?: string
  summary?: string
  description?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
}

// Brazil has had a single fixed UTC-3 offset nationwide since abolishing DST
// in 2019 — but Google's timestamps carry their own offset (whatever the
// calendar's timezone is), so this converts to BRT civil time properly
// instead of assuming the string is already -03:00.
const BR_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function toBrDateTime(iso: string): { date: string; time: string } {
  const parts = BR_FORMATTER.formatToParts(new Date(iso))
  const get = (type: string) => parts.find((p) => p.type === type)!.value
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

async function refreshAccessToken(refreshToken: string): Promise<string | null> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      grant_type: 'refresh_token',
    }),
  })
  if (!res.ok) {
    console.error('refresh token exchange failed', await res.text())
    return null
  }
  const data = (await res.json()) as { access_token?: string }
  return data.access_token ?? null
}

// deno-lint-ignore no-explicit-any
async function syncOneConnection(admin: any, connection: { id: string; consultant_id: string; refresh_token: string; google_calendar_id: string; sync_token: string | null }) {
  const accessToken = await refreshAccessToken(connection.refresh_token)
  if (!accessToken) return { ok: false }

  let pageToken: string | undefined
  let nextSyncToken: string | undefined
  let syncToken = connection.sync_token ?? undefined
  const calendarId = encodeURIComponent(connection.google_calendar_id)

  // syncToken is a one-shot credential: once Google rejects it (410, usually
  // because too much time passed since the last sync), the only recovery is
  // dropping it and doing a fresh full sync from "now" forward.
  for (let attempt = 0; attempt < 2; attempt++) {
    let hadTokenError = false
    do {
      const params = new URLSearchParams({ singleEvents: 'true', maxResults: '250' })
      if (pageToken) params.set('pageToken', pageToken)
      if (syncToken) params.set('syncToken', syncToken)
      else {
        params.set('timeMin', new Date().toISOString())
        params.set('orderBy', 'startTime')
      }

      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?${params.toString()}`,
        { headers: { Authorization: `Bearer ${accessToken}` } },
      )

      if (res.status === 410) {
        hadTokenError = true
        syncToken = undefined
        pageToken = undefined
        break
      }
      if (!res.ok) {
        console.error(`calendar list failed for connection ${connection.id}`, await res.text())
        return { ok: false }
      }

      const data = (await res.json()) as { items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string }
      for (const event of data.items ?? []) {
        if (!event.start?.dateTime || !event.end?.dateTime) continue // skip all-day events — no hour slot to place them in

        if (event.status === 'cancelled') {
          await admin
            .from('google_calendar_drafts')
            .delete()
            .eq('consultant_id', connection.consultant_id)
            .eq('google_event_id', event.id)
          continue
        }

        const { date, time } = toBrDateTime(event.start.dateTime)
        const durationHours = (new Date(event.end.dateTime).getTime() - new Date(event.start.dateTime).getTime()) / 3_600_000

        await admin.from('google_calendar_drafts').upsert(
          {
            consultant_id: connection.consultant_id,
            google_event_id: event.id,
            summary: event.summary ?? null,
            description: event.description ?? null,
            date,
            time,
            duration: Math.max(0.5, durationHours),
          },
          { onConflict: 'consultant_id,google_event_id' },
        )
      }

      pageToken = data.nextPageToken
      if (data.nextSyncToken) nextSyncToken = data.nextSyncToken
    } while (pageToken)

    if (!hadTokenError) break
  }

  await admin
    .from('google_calendar_connections')
    .update({ sync_token: nextSyncToken ?? null, last_synced_at: new Date().toISOString() })
    .eq('id', connection.id)

  return { ok: true }
}

Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET')
  if (cronSecret && req.headers.get('x-cron-secret') !== cronSecret) {
    return json({ error: 'Não autorizado.' }, 401)
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: connections, error } = await admin
    .from('google_calendar_connections')
    .select('id, consultant_id, refresh_token, google_calendar_id, sync_token')
  if (error) return json({ error: error.message }, 500)

  let synced = 0
  for (const connection of connections ?? []) {
    const result = await syncOneConnection(admin, connection)
    if (result.ok) synced++
  }

  return json({ ok: true, synced, total: connections?.length ?? 0 })
})
