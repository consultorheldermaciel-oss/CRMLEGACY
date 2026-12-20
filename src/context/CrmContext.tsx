import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase, functionErrorMessage } from '../lib/supabase'
import { useAuth } from './AuthContext'
import { computeAutoCutucaoCandidates, computeAutoLeadFrioCandidates } from '../lib/autoCutucao'
import type {
  Appointment,
  AppointmentType,
  Client,
  Dependent,
  GoogleCalendarConnection,
  GoogleCalendarDraft,
  HotLead,
  Policy,
  Profile,
  Reminder,
  Task,
  WeeklySelfReport,
} from '../lib/types'
import { buildWeeklyReport, compareSelfReport, type SelfReportInput } from '../lib/report'
import { dstr } from '../lib/format'

interface CrmState {
  consultants: Profile[]
  appointments: Appointment[]
  tasks: Task[]
  reminders: Reminder[]
  dependents: Dependent[]
  clients: Client[]
  policies: Policy[]
  hotLeads: HotLead[]
  selfReports: WeeklySelfReport[]
  googleCalendarConnections: GoogleCalendarConnection[]
  googleCalendarDrafts: GoogleCalendarDraft[]
  dismissedReminderIds: Set<string>
  loading: boolean
  refresh: () => Promise<void>
  createAppointment: (
    payload: Omit<Appointment, 'id' | 'created_at' | 'updated_at' | 'created_by' | 'reminder_sent' | 'manager_notified'>,
  ) => Promise<Appointment | null>
  updateAppointment: (id: string, patch: Partial<Appointment>) => Promise<void>
  deleteAppointment: (id: string) => Promise<void>
  createTask: (payload: { consultant_id: string; text: string; deadline: string }) => Promise<void>
  markTaskDone: (id: string) => Promise<void>
  updateConsultant: (id: string, patch: Partial<Profile>) => Promise<void>
  removeConsultant: (id: string) => Promise<void>
  dismissReminder: (id: string) => Promise<void>
  createReminder: (payload: { icon: string; title: string; date: string }) => Promise<void>
  inviteConsultant: (payload: {
    name: string
    email: string
    roleToGrant?: 'consultor' | 'lider' | 'diretor'
  }) => Promise<{ error: string | null; inviteLink: string | null }>
  toggleHierarchy: (enabled: boolean) => Promise<{ error: string | null }>
  checkLiderBusy: (
    date: string,
    hour: number,
    duration: number,
    excludeConsultantId?: string | null,
  ) => Promise<boolean>
  updateMyColor: (color: string) => Promise<{ error: string | null }>
  updateMyProfileInfo: (info: {
    name: string
    phone: string | null
    birth_date: string | null
    address: string | null
    spouse_name: string | null
    spouse_phone: string | null
    spouse_birth_date: string | null
    spouse_email: string | null
  }) => Promise<{ error: string | null }>
  updateMyNotifyLeadMinutes: (minutes: number) => Promise<{ error: string | null }>
  updateMyNotifyWhatsapp: (enabled: boolean) => Promise<{ error: string | null }>
  savePushSubscription: (sub: { endpoint: string; p256dh: string; auth: string }) => Promise<{ error: string | null }>
  removePushSubscription: (endpoint: string) => Promise<void>
  createDependent: (payload: { consultant_id: string; name: string; birth_date: string | null }) => Promise<void>
  updateDependent: (id: string, patch: Partial<Dependent>) => Promise<void>
  removeDependent: (id: string) => Promise<void>
  uploadAvatar: (consultantId: string, file: File) => Promise<{ error: string | null }>
  createClient: (payload: {
    consultant_id: string
    name: string
    phone: string | null
    birth_date: string | null
    notes: string | null
  }) => Promise<Client | null>
  updateClient: (id: string, patch: Partial<Client>) => Promise<void>
  removeClient: (id: string) => Promise<void>
  createPolicy: (payload: Omit<Policy, 'id' | 'created_at'>) => Promise<Policy | null>
  updatePolicy: (id: string, patch: Partial<Policy>) => Promise<void>
  removePolicy: (id: string) => Promise<void>
  uploadPolicyDocument: (
    consultantId: string,
    policyId: string,
    file: File,
  ) => Promise<{ error: string | null }>
  getPolicyDocumentUrl: (path: string) => Promise<string | null>
  createHotLead: (payload: Omit<HotLead, 'id' | 'created_at'>) => Promise<HotLead | null>
  createHotLeadsBulk: (payload: Omit<HotLead, 'id' | 'created_at'>[]) => Promise<{ error: string | null; count: number }>
  removeHotLead: (id: string) => Promise<void>
  submitSelfReport: (weekStart: string, input: SelfReportInput) => Promise<{ error: string | null; hasDivergence: boolean }>
  startGoogleCalendarConnect: () => Promise<{ error: string | null }>
  disconnectGoogleCalendar: () => Promise<void>
  classifyGoogleCalendarDraft: (draftId: string, type: AppointmentType) => Promise<void>
  dismissGoogleCalendarDraft: (draftId: string) => Promise<void>
}

const CrmContext = createContext<CrmState | undefined>(undefined)

export function CrmProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth()
  const [consultants, setConsultants] = useState<Profile[]>([])
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [reminders, setReminders] = useState<Reminder[]>([])
  const [dependents, setDependents] = useState<Dependent[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [policies, setPolicies] = useState<Policy[]>([])
  const [hotLeads, setHotLeads] = useState<HotLead[]>([])
  const [selfReports, setSelfReports] = useState<WeeklySelfReport[]>([])
  const [googleCalendarConnections, setGoogleCalendarConnections] = useState<GoogleCalendarConnection[]>([])
  const [googleCalendarDrafts, setGoogleCalendarDrafts] = useState<GoogleCalendarDraft[]>([])
  const [dismissedReminderIds, setDismissedReminderIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)

  async function refresh() {
    if (!session) return
    setLoading(true)
    const [c, a, t, r, d, dep, cli, pol, hot, self, gcalConn, gcalDraft] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'),
      supabase.from('appointments').select('*').order('date').order('time'),
      supabase.from('tasks').select('*').order('deadline'),
      supabase.from('reminders').select('*').order('date'),
      supabase.from('dismissed_reminders').select('reminder_id').eq('profile_id', session.user.id),
      supabase.from('dependents').select('*').order('created_at'),
      supabase.from('clients').select('*').order('name'),
      supabase.from('policies').select('*').order('created_at'),
      supabase.from('hot_leads').select('*').order('created_at', { ascending: false }),
      supabase.from('weekly_self_reports').select('*').order('week_start', { ascending: false }),
      // Never select refresh_token here — it's a Google OAuth credential and
      // this list is also visible to the consultor's líder (manages() RLS).
      supabase.from('google_calendar_connections').select('id, consultant_id, google_calendar_id, last_synced_at, created_at'),
      supabase.from('google_calendar_drafts').select('*').order('date').order('time'),
    ])
    setConsultants((c.data as Profile[]) ?? [])
    setAppointments((a.data as Appointment[]) ?? [])
    setTasks((t.data as Task[]) ?? [])
    setReminders((r.data as Reminder[]) ?? [])
    setDismissedReminderIds(new Set((d.data ?? []).map((row) => row.reminder_id as string)))
    setDependents((dep.data as Dependent[]) ?? [])
    setClients((cli.data as Client[]) ?? [])
    setPolicies((pol.data as Policy[]) ?? [])
    setHotLeads((hot.data as HotLead[]) ?? [])
    setSelfReports((self.data as WeeklySelfReport[]) ?? [])
    setGoogleCalendarConnections((gcalConn.data as GoogleCalendarConnection[]) ?? [])
    setGoogleCalendarDrafts((gcalDraft.data as GoogleCalendarDraft[]) ?? [])
    setLoading(false)
  }

  useEffect(() => {
    if (!session || !profile) {
      setLoading(false)
      return
    }
    refresh()

    const channel = supabase
      .channel('crm-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reminders' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dependents' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'policies' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hot_leads' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'weekly_self_reports' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'google_calendar_connections' }, () => refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'google_calendar_drafts' }, () => refresh())
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, profile?.id])

  // Whenever a policy misses its entrega/recalibrar deadline, auto-insert a
  // Cutucão task assigned by the consultor's líder — so it shows up in
  // Lembretes without anyone having to create it by hand. The unique index
  // on (auto_policy_id, auto_kind) keeps this idempotent across sessions.
  useEffect(() => {
    if (!session || loading) return
    const candidates = computeAutoCutucaoCandidates(policies, consultants, clients, tasks, new Date())
    candidates.forEach((c) => {
      supabase
        .from('tasks')
        .insert(c)
        .then(({ error }) => {
          if (error && error.code !== '23505') console.error(error) // eslint-disable-line no-console
        })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, loading, policies, consultants, clients, tasks])

  // Same idempotent auto-Cutucão pattern, for Lista HOT contacts that went
  // cold (no appointment scheduled past the consultor's threshold).
  useEffect(() => {
    if (!session || loading) return
    const candidates = computeAutoLeadFrioCandidates(hotLeads, appointments, consultants, tasks, new Date())
    candidates.forEach((c) => {
      supabase
        .from('tasks')
        .insert(c)
        .then(({ error }) => {
          if (error && error.code !== '23505') console.error(error) // eslint-disable-line no-console
        })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, loading, hotLeads, appointments, consultants, tasks])

  async function createAppointment(
    payload: Omit<Appointment, 'id' | 'created_at' | 'updated_at' | 'created_by' | 'reminder_sent' | 'manager_notified'>,
  ) {
    if (!session) return null
    const { data, error } = await supabase
      .from('appointments')
      .insert({ ...payload, created_by: session.user.id })
      .select()
      .single()
    if (error) {
      // eslint-disable-next-line no-console
      console.error(error)
      return null
    }
    await refresh()
    return data as Appointment
  }

  async function updateAppointment(id: string, patch: Partial<Appointment>) {
    // Rescheduling to a new date/time re-arms the reminder, unless the
    // caller is explicitly setting reminder_sent itself.
    const finalPatch =
      (patch.date !== undefined || patch.time !== undefined) && patch.reminder_sent === undefined
        ? { ...patch, reminder_sent: false }
        : patch
    const { error } = await supabase.from('appointments').update(finalPatch).eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function deleteAppointment(id: string) {
    const { error } = await supabase.from('appointments').delete().eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function createTask(payload: { consultant_id: string; text: string; deadline: string }) {
    if (!session) return
    const { error } = await supabase.from('tasks').insert({ ...payload, assigned_by: session.user.id })
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function markTaskDone(id: string) {
    const { error } = await supabase.from('tasks').update({ done: true }).eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function updateConsultant(id: string, patch: Partial<Profile>) {
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function removeConsultant(id: string) {
    const { error } = await supabase.from('profiles').delete().eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function dismissReminder(id: string) {
    if (!session) return
    await supabase.from('dismissed_reminders').insert({ reminder_id: id, profile_id: session.user.id })
    setDismissedReminderIds((prev) => new Set(prev).add(id))
  }

  async function createReminder(payload: { icon: string; title: string; date: string }) {
    if (!session) return
    await supabase.from('reminders').insert({ ...payload, created_by: session.user.id })
    await refresh()
  }

  async function inviteConsultant(payload: { name: string; email: string }) {
    const appOrigin = window.location.origin
    const { data, error } = await supabase.functions.invoke('invite-consultor', {
      body: { ...payload, appOrigin },
    })
    if (error) return { error: await functionErrorMessage(error), inviteLink: null }
    if (data?.error) return { error: data.error as string, inviteLink: null }
    return { error: null, inviteLink: (data?.inviteLink as string) ?? null }
  }

  async function toggleHierarchy(enabled: boolean) {
    const { data, error } = await supabase.functions.invoke('toggle-hierarchy', { body: { enabled } })
    if (error) return { error: await functionErrorMessage(error) }
    if (data?.error) return { error: data.error as string }
    await refresh()
    return { error: null }
  }

  async function checkLiderBusy(
    date: string,
    hour: number,
    duration: number,
    excludeConsultantId?: string | null,
  ) {
    const { data, error } = await supabase.rpc('lider_busy_at', {
      p_date: date,
      p_hour: hour,
      p_duration: duration,
      p_exclude_consultant_id: excludeConsultantId ?? null,
    })
    if (error) {
      console.error(error) // eslint-disable-line no-console
      return false
    }
    return Boolean(data)
  }

  async function updateMyColor(color: string) {
    const { error } = await supabase.rpc('set_own_color', { new_color: color })
    if (error) return { error: error.message }
    await refresh()
    return { error: null }
  }

  async function updateMyProfileInfo(info: {
    name: string
    phone: string | null
    birth_date: string | null
    address: string | null
    spouse_name: string | null
    spouse_phone: string | null
    spouse_birth_date: string | null
    spouse_email: string | null
  }) {
    const { error } = await supabase.rpc('set_own_profile_info', {
      p_name: info.name,
      p_phone: info.phone,
      p_birth_date: info.birth_date,
      p_address: info.address,
      p_spouse_name: info.spouse_name,
      p_spouse_phone: info.spouse_phone,
      p_spouse_birth_date: info.spouse_birth_date,
      p_spouse_email: info.spouse_email,
    })
    if (error) return { error: error.message }
    await refresh()
    return { error: null }
  }

  async function updateMyNotifyLeadMinutes(minutes: number) {
    const { error } = await supabase.rpc('set_own_notify_lead_minutes', { minutes })
    if (error) return { error: error.message }
    await refresh()
    return { error: null }
  }

  async function updateMyNotifyWhatsapp(enabled: boolean) {
    const { error } = await supabase.rpc('set_own_notify_whatsapp', { enabled })
    if (error) return { error: error.message }
    await refresh()
    return { error: null }
  }

  async function savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string }) {
    if (!session) return { error: 'Não autenticado.' }
    const { error } = await supabase.from('push_subscriptions').upsert(
      { consultant_id: session.user.id, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
      { onConflict: 'endpoint' },
    )
    if (error) return { error: error.message }
    return { error: null }
  }

  async function removePushSubscription(endpoint: string) {
    await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
  }

  async function createDependent(payload: { consultant_id: string; name: string; birth_date: string | null }) {
    const { error } = await supabase.from('dependents').insert(payload)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function updateDependent(id: string, patch: Partial<Dependent>) {
    const { error } = await supabase.from('dependents').update(patch).eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function removeDependent(id: string) {
    const { error } = await supabase.from('dependents').delete().eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function createClient(payload: {
    consultant_id: string
    name: string
    phone: string | null
    birth_date: string | null
    notes: string | null
  }) {
    const { data, error } = await supabase.from('clients').insert(payload).select().single()
    if (error) {
      console.error(error) // eslint-disable-line no-console
      return null
    }
    await refresh()
    return data as Client
  }

  async function updateClient(id: string, patch: Partial<Client>) {
    const { error } = await supabase.from('clients').update(patch).eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function removeClient(id: string) {
    const { error } = await supabase.from('clients').delete().eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function createHotLead(payload: Omit<HotLead, 'id' | 'created_at'>) {
    const { data, error } = await supabase.from('hot_leads').insert(payload).select().single()
    if (error) {
      console.error(error) // eslint-disable-line no-console
      return null
    }
    await refresh()
    return data as HotLead
  }

  async function createHotLeadsBulk(payload: Omit<HotLead, 'id' | 'created_at'>[]) {
    if (payload.length === 0) return { error: null, count: 0 }
    const { error } = await supabase.from('hot_leads').insert(payload)
    if (error) {
      console.error(error) // eslint-disable-line no-console
      return { error: error.message, count: 0 }
    }
    await refresh()
    return { error: null, count: payload.length }
  }

  async function removeHotLead(id: string) {
    const { error } = await supabase.from('hot_leads').delete().eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function createPolicy(payload: Omit<Policy, 'id' | 'created_at'>) {
    const { data, error } = await supabase.from('policies').insert(payload).select().single()
    if (error) {
      console.error(error) // eslint-disable-line no-console
      return null
    }
    await refresh()
    return data as Policy
  }

  async function updatePolicy(id: string, patch: Partial<Policy>) {
    const { error } = await supabase.from('policies').update(patch).eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function removePolicy(id: string) {
    const { error } = await supabase.from('policies').delete().eq('id', id)
    if (error) console.error(error) // eslint-disable-line no-console
    await refresh()
  }

  async function uploadPolicyDocument(consultantId: string, policyId: string, file: File) {
    const ext = file.name.split('.').pop() || 'pdf'
    const path = `${consultantId}/${policyId}/${Date.now()}.${ext}`
    const { error: uploadError } = await supabase.storage.from('policy-documents').upload(path, file, { upsert: true })
    if (uploadError) return { error: uploadError.message }
    await updatePolicy(policyId, { document_path: path })
    return { error: null }
  }

  async function getPolicyDocumentUrl(path: string) {
    const { data, error } = await supabase.storage.from('policy-documents').createSignedUrl(path, 60)
    if (error) {
      console.error(error) // eslint-disable-line no-console
      return null
    }
    return data.signedUrl
  }

  async function uploadAvatar(consultantId: string, file: File) {
    const ext = file.name.split('.').pop() || 'jpg'
    const path = `${consultantId}/${Date.now()}.${ext}`
    const { error: uploadError } = await supabase.storage.from('avatars').upload(path, file, { upsert: true })
    if (uploadError) return { error: uploadError.message }
    const { data } = supabase.storage.from('avatars').getPublicUrl(path)
    await updateConsultant(consultantId, { avatar_url: data.publicUrl })
    return { error: null }
  }

  // Compares what the consultor typed against what buildWeeklyReport computes
  // from their OWN appointments for that same week, then stores the row —
  // flagged for the líder when the two disagree by more than a rounding
  // margin (see compareSelfReport). Reuses the once-a-minute cron
  // (send-appointment-reminders) to actually push the líder, the same way
  // migration 0025 does for wants_manager — see that function for why.
  async function submitSelfReport(weekStart: string, input: SelfReportInput) {
    if (!session) return { error: 'Não autenticado.', hasDivergence: false }
    const [y, m, d] = weekStart.split('-').map(Number)
    const startDate = new Date(y, m - 1, d)
    const endDate = new Date(startDate)
    endDate.setDate(startDate.getDate() + 6)
    const weekEnd = dstr(endDate.getFullYear(), endDate.getMonth(), endDate.getDate())

    const myProfile = consultants.find((c) => c.id === session.user.id)
    if (!myProfile) return { error: 'Perfil não encontrado.', hasDivergence: false }

    const { rows } = buildWeeklyReport(appointments, [myProfile], weekStart, weekEnd)
    const computed = rows[0]
    const { hasDivergence, details } = compareSelfReport(input, computed)

    const { error } = await supabase.from('weekly_self_reports').upsert(
      {
        consultant_id: session.user.id,
        week_start: weekStart,
        apolices_count: input.apolicesCount,
        premio_anualizado: input.premioAnualizado,
        capital_segurado_morte: input.capitalSeguradoMorte,
        capital_segurado_ah: input.capitalSeguradoAh,
        has_divergence: hasDivergence,
        divergence_details: hasDivergence ? details : null,
        manager_notified: !hasDivergence,
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'consultant_id,week_start' },
    )
    if (error) return { error: error.message, hasDivergence }
    await refresh()
    return { error: null, hasDivergence }
  }

  // Kicks off the Google OAuth consent flow for the CALLER's own calendar —
  // the Edge Function reads who's asking from the Supabase JWT it verifies
  // itself, builds a signed `state`, and hands back the Google URL to
  // redirect the browser to. The actual token exchange happens on Google's
  // callback to google-oauth-callback, not here.
  async function startGoogleCalendarConnect() {
    const { data, error } = await supabase.functions.invoke('google-oauth-start')
    if (error) return { error: await functionErrorMessage(error) }
    if (data?.error) return { error: data.error as string }
    const url = data?.url as string | undefined
    if (!url) return { error: 'Não recebi o link de autorização do Google.' }
    window.location.href = url
    return { error: null }
  }

  async function disconnectGoogleCalendar() {
    if (!session) return
    await supabase.from('google_calendar_connections').delete().eq('consultant_id', session.user.id)
    await refresh()
  }

  // Turns a raw Google Calendar draft into a real appointment — the only
  // moment a Google event gains the business meaning (abordagem/fechamento/
  // etc.) the rest of the app depends on — then removes the draft.
  async function classifyGoogleCalendarDraft(draftId: string, type: AppointmentType) {
    const draft = googleCalendarDrafts.find((d) => d.id === draftId)
    if (!draft) return
    const created = await createAppointment({
      consultant_id: draft.consultant_id,
      client_name: draft.summary?.trim() || 'Evento do Google',
      type,
      event_kind: type === 'evento' ? 'Evento do Google Calendar' : null,
      duration: Math.max(1, Math.round(draft.duration)),
      date: draft.date,
      time: draft.time,
      status: 'agendado',
      wants_manager: false,
      manager_response: null,
      locked_by_lider: false,
      anamnese: {},
      policy_closed: null,
      premium: null,
      product: null,
      capital_segurado: null,
      capital_segurado_ah: null,
      recommendations: 0,
      notes: draft.description ?? null,
      policy_delivered: null,
      fechamento_agendado: false,
      linked_appointment_id: null,
    })
    if (!created) return
    await supabase.from('google_calendar_drafts').delete().eq('id', draftId)
    await refresh()
  }

  async function dismissGoogleCalendarDraft(draftId: string) {
    await supabase.from('google_calendar_drafts').delete().eq('id', draftId)
    await refresh()
  }

  const value = useMemo(
    () => ({
      consultants,
      appointments,
      tasks,
      reminders,
      dependents,
      clients,
      policies,
      hotLeads,
      selfReports,
      googleCalendarConnections,
      googleCalendarDrafts,
      dismissedReminderIds,
      loading,
      refresh,
      createAppointment,
      updateAppointment,
      deleteAppointment,
      createTask,
      markTaskDone,
      updateConsultant,
      removeConsultant,
      dismissReminder,
      createReminder,
      inviteConsultant,
      toggleHierarchy,
      checkLiderBusy,
      updateMyColor,
      updateMyProfileInfo,
      updateMyNotifyLeadMinutes,
      updateMyNotifyWhatsapp,
      savePushSubscription,
      removePushSubscription,
      createDependent,
      updateDependent,
      removeDependent,
      uploadAvatar,
      createClient,
      updateClient,
      removeClient,
      createPolicy,
      updatePolicy,
      removePolicy,
      uploadPolicyDocument,
      getPolicyDocumentUrl,
      createHotLead,
      createHotLeadsBulk,
      removeHotLead,
      submitSelfReport,
      startGoogleCalendarConnect,
      disconnectGoogleCalendar,
      classifyGoogleCalendarDraft,
      dismissGoogleCalendarDraft,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      consultants,
      appointments,
      tasks,
      reminders,
      dependents,
      clients,
      policies,
      hotLeads,
      selfReports,
      googleCalendarConnections,
      googleCalendarDrafts,
      dismissedReminderIds,
      loading,
    ],
  )

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>
}

export function useCrm() {
  const ctx = useContext(CrmContext)
  if (!ctx) throw new Error('useCrm must be used within CrmProvider')
  return ctx
}
