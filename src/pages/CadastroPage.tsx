import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useCrm } from '../context/CrmContext'
import { toTitleCase } from '../lib/format'

/** Self-service version of what the líder used to have to type in by hand
 * per consultor (Equipe → editar) — phone, birth date, address, spouse and
 * children. Feeds straight into the existing birthday-reminder system
 * (lib/birthdays.ts) the moment it's filled in, nothing else to wire up.
 * Required fields (name/phone/birth_date/address) are what AppShell checks
 * to decide whether to force this screen before anything else. */
export function CadastroPage() {
  const { profile, refreshProfile } = useAuth()
  const { updateMyProfileInfo, dependents, createDependent, updateDependent, removeDependent } = useCrm()
  const [name, setName] = useState(profile?.name ?? '')
  const [phone, setPhone] = useState(profile?.phone ?? '')
  const [birthDate, setBirthDate] = useState(profile?.birth_date ?? '')
  const [address, setAddress] = useState(profile?.address ?? '')
  const [spouseName, setSpouseName] = useState(profile?.spouse_name ?? '')
  const [spousePhone, setSpousePhone] = useState(profile?.spouse_phone ?? '')
  const [spouseBirthDate, setSpouseBirthDate] = useState(profile?.spouse_birth_date ?? '')
  const [spouseEmail, setSpouseEmail] = useState(profile?.spouse_email ?? '')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!profile) return null
  const myDependents = dependents.filter((d) => d.consultant_id === profile.id)
  const missingRequired = !phone.trim() || !birthDate || !address.trim()

  async function handleSave() {
    if (!name.trim() || !phone.trim() || !birthDate || !address.trim()) {
      setError('Nome, telefone, data de nascimento e endereço são obrigatórios.')
      return
    }
    setSaving(true)
    setError(null)
    const { error } = await updateMyProfileInfo({
      name: toTitleCase(name),
      phone: phone.trim(),
      birth_date: birthDate,
      address: address.trim(),
      spouse_name: spouseName.trim() ? toTitleCase(spouseName) : null,
      spouse_phone: spousePhone.trim() || null,
      spouse_birth_date: spouseBirthDate || null,
      spouse_email: spouseEmail.trim() || null,
    })
    setSaving(false)
    if (error) setError(error)
    else {
      // updateMyProfileInfo refreshes CrmContext's own consultant list, but
      // AppShell's "is cadastro still required" gate reads from AuthContext's
      // profile — a separate snapshot that only this call updates, otherwise
      // the gate never notices and keeps blocking the rest of the app.
      await refreshProfile()
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    }
  }

  return (
    <div className="flex flex-col gap-5 max-w-[560px]">
      {missingRequired && (
        <div className="bg-[#FCEFD9] text-[#9C6B0A] rounded-xl px-4 py-3 text-[12.5px] font-semibold">
          ⚠️ Complete os campos obrigatórios abaixo pra continuar usando o Legacy.
        </div>
      )}

      <div className="bg-card border border-border rounded-2xl p-5">
        <div className="font-heading font-bold text-[17px] mb-1">📋 Meu Cadastro</div>
        <div className="text-xs text-text-faint mb-4">
          Esses dados ficam só com o seu líder — ajudam a não esquecer aniversário, ligar na hora certa, e mandar um
          presente quando for o caso.
        </div>

        <div className="flex flex-col gap-3">
          <label className="text-xs text-text-muted flex flex-col gap-1">
            Nome completo *
            <input value={name} onChange={(e) => setName(e.target.value)} className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]" />
          </label>
          <label className="text-xs text-text-muted flex flex-col gap-1">
            Telefone *
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-0000" className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]" />
          </label>
          <label className="text-xs text-text-muted flex flex-col gap-1">
            Data de nascimento *
            <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]" />
          </label>
          <label className="text-xs text-text-muted flex flex-col gap-1">
            Endereço *
            <textarea
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              rows={2}
              placeholder="Rua, número, bairro, cidade"
              className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px] resize-none"
            />
          </label>
          <div className="text-[12px] text-text-faint">
            E-mail de login: <span className="font-semibold">{profile.email}</span>
          </div>
        </div>
      </div>

      <div className="bg-card border border-border rounded-2xl p-5">
        <div className="font-heading font-bold text-[15px] mb-1">💑 Cônjuge</div>
        <div className="text-xs text-text-faint mb-3.5">Se não tiver, pode deixar em branco.</div>
        <div className="flex flex-col gap-3">
          <label className="text-xs text-text-muted flex flex-col gap-1">
            Nome
            <input value={spouseName} onChange={(e) => setSpouseName(e.target.value)} className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]" />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-xs text-text-muted flex flex-col gap-1">
              Telefone
              <input value={spousePhone} onChange={(e) => setSpousePhone(e.target.value)} className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]" />
            </label>
            <label className="text-xs text-text-muted flex flex-col gap-1">
              Data de nascimento
              <input type="date" value={spouseBirthDate} onChange={(e) => setSpouseBirthDate(e.target.value)} className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]" />
            </label>
          </div>
          <label className="text-xs text-text-muted flex flex-col gap-1">
            E-mail
            <input value={spouseEmail} onChange={(e) => setSpouseEmail(e.target.value)} className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]" />
          </label>
        </div>
      </div>

      <DependentsSection consultantId={profile.id} dependents={myDependents} createDependent={createDependent} updateDependent={updateDependent} removeDependent={removeDependent} />

      {error && <div className="text-[12.5px] font-semibold text-[#B23030]">{error}</div>}

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        className="bg-navy text-white border-none rounded-lg py-3 text-sm font-bold w-full disabled:opacity-60"
      >
        {saving ? 'Salvando…' : saved ? '✅ Salvo!' : 'Salvar cadastro'}
      </button>
    </div>
  )
}

function DependentsSection({
  consultantId,
  dependents,
  createDependent,
  updateDependent,
  removeDependent,
}: {
  consultantId: string
  dependents: { id: string; name: string; birth_date: string | null }[]
  createDependent: (payload: { consultant_id: string; name: string; birth_date: string | null }) => Promise<void>
  updateDependent: (id: string, patch: { name?: string; birth_date?: string | null }) => Promise<void>
  removeDependent: (id: string) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [birthDate, setBirthDate] = useState('')

  return (
    <div className="bg-card border border-border rounded-2xl p-5">
      <div className="font-heading font-bold text-[15px] mb-1">👶 Filhos</div>
      <div className="text-xs text-text-faint mb-3.5">Nome completo e data de nascimento de cada um, se tiver.</div>
      <div className="flex flex-col gap-2 mb-3">
        {dependents.map((d) => (
          <div key={d.id} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
            <input
              defaultValue={d.name}
              onBlur={(e) => updateDependent(d.id, { name: toTitleCase(e.target.value) })}
              className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]"
            />
            <input
              type="date"
              defaultValue={d.birth_date ?? ''}
              onBlur={(e) => updateDependent(d.id, { birth_date: e.target.value || null })}
              className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]"
            />
            <button type="button" onClick={() => removeDependent(d.id)} className="bg-transparent border-none text-text-faint text-[15px] p-1">
              🗑️
            </button>
          </div>
        ))}
        {dependents.length === 0 && <div className="text-[12px] text-text-faint">Nenhum filho cadastrado ainda.</div>}
      </div>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome do filho(a)"
          className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]"
        />
        <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="border border-[#D8D5CD] rounded-lg px-2.5 py-2 text-[13px]" />
        <button
          type="button"
          onClick={() => {
            if (!name.trim()) return
            createDependent({ consultant_id: consultantId, name: toTitleCase(name), birth_date: birthDate || null })
            setName('')
            setBirthDate('')
          }}
          className="bg-navy text-white border-none rounded-lg px-3 py-2 text-xs font-semibold"
        >
          +
        </button>
      </div>
    </div>
  )
}
