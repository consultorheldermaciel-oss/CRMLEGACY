// Edge Function: google-oauth-start
// Step 1 of connecting a consultor's Google Calendar (read-only): builds the
// Google consent URL the browser should redirect to. Requires a valid
// Supabase session (JWT verification is ON for this function in the
// dashboard) so it knows, from the token itself, which profile is asking —
// never trusts a client-supplied id.
// Deploy: paste into Supabase Dashboard → Edge Functions → google-oauth-start
//
// Required secrets (shared project-level, Edge Functions → Secrets):
// GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (only GOOGLE_CLIENT_ID is used
// here; the secret is only needed by google-oauth-callback, but both get
// set together), GOOGLE_REDIRECT_URI (must exactly match what's registered
// in Google Cloud Console — e.g.
// https://<project-ref>.supabase.co/functions/v1/google-oauth-callback),
// OAUTH_STATE_SECRET (any random string — signs the `state` param so the
// callback can trust which consultor it belongs to without a client being
// able to forge it).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders })
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'Não autenticado.' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const caller = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
  const { data: userData, error: userError } = await caller.auth.getUser()
  if (userError || !userData.user) return json({ error: 'Sessão inválida.' }, 401)

  const consultantId = userData.user.id
  const timestamp = Date.now().toString()
  const payload = `${consultantId}.${timestamp}`
  const signature = await hmacHex(Deno.env.get('OAUTH_STATE_SECRET')!, payload)
  const state = `${payload}.${signature}`

  const params = new URLSearchParams({
    client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
    redirect_uri: Deno.env.get('GOOGLE_REDIRECT_URI')!,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/calendar.readonly',
    access_type: 'offline',
    prompt: 'consent',
    state,
  })

  return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` })
})
