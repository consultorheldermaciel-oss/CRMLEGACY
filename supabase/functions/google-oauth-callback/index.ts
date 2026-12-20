// Edge Function: google-oauth-callback
// Step 2: Google redirects here with ?code=...&state=... after the
// consultor approves (or ?error=... if they cancel). JWT Verification must
// be OFF for this function — Google calls it directly, with no Supabase
// session of its own; the `state` param (signed in google-oauth-start) is
// what proves which consultor this belongs to.
// Deploy: paste into Supabase Dashboard → Edge Functions → google-oauth-callback
//
// Same secrets as google-oauth-start, plus GOOGLE_CLIENT_SECRET (needed
// here to exchange the code for tokens) and SUPABASE_SERVICE_ROLE_KEY
// (auto-provided by the platform) to write the connection row.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const APP_URL = 'https://crmlegacy.vercel.app'
// state must have been signed within this window — just generous enough to
// cover someone taking their time on Google's consent screen.
const STATE_MAX_AGE_MS = 10 * 60 * 1000

function redirect(path: string) {
  return new Response(null, { status: 302, headers: { Location: `${APP_URL}${path}` } })
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function verifyState(state: string): Promise<string | null> {
  const parts = state.split('.')
  if (parts.length !== 3) return null
  const [consultantId, timestamp, signature] = parts
  const expected = await hmacHex(Deno.env.get('OAUTH_STATE_SECRET')!, `${consultantId}.${timestamp}`)
  if (expected !== signature) return null
  if (Date.now() - Number(timestamp) > STATE_MAX_AGE_MS) return null
  return consultantId
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  if (url.searchParams.get('error')) return redirect('/?gcal=cancelled')

  const code = url.searchParams.get('code')
  const state = url.searchParams.get('state')
  if (!code || !state) return redirect('/?gcal=error')

  const consultantId = await verifyState(state)
  if (!consultantId) return redirect('/?gcal=error')

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      redirect_uri: Deno.env.get('GOOGLE_REDIRECT_URI')!,
      grant_type: 'authorization_code',
    }),
  })
  if (!tokenRes.ok) {
    console.error('token exchange failed', await tokenRes.text())
    return redirect('/?gcal=error')
  }
  const tokenData = (await tokenRes.json()) as { refresh_token?: string }
  if (!tokenData.refresh_token) {
    // Happens if Google decides not to re-issue one — access_type=offline +
    // prompt=consent on the start side should prevent this, but if it ever
    // does, the consultor needs to disconnect any stale Google-side grant
    // first (myaccount.google.com/permissions) and try again.
    console.error('no refresh_token in response', tokenData)
    return redirect('/?gcal=error')
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { error } = await admin.from('google_calendar_connections').upsert(
    { consultant_id: consultantId, refresh_token: tokenData.refresh_token, google_calendar_id: 'primary' },
    { onConflict: 'consultant_id' },
  )
  if (error) {
    console.error(error)
    return redirect('/?gcal=error')
  }

  return redirect('/?gcal=connected')
})
