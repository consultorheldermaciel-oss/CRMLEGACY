import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Header } from '../components/Header'
import { TaskModal } from '../components/modals/TaskModal'
import { useAuth } from '../context/AuthContext'
import { useUi } from '../context/UiContext'
import { DashboardPage } from './DashboardPage'
import { EquipePage } from './EquipePage'
import { RemuneracaoPage } from './RemuneracaoPage'
import { LembretesPage } from './LembretesPage'
import { CarteiraPage } from './CarteiraPage'
import { HotListPage } from './HotListPage'
import { FunnelPage } from './FunnelPage'
import { CadastroPage } from './CadastroPage'

const GCAL_MESSAGES: Record<string, { text: string; ok: boolean }> = {
  connected: { text: '✅ Google Calendar conectado! Os eventos vão aparecer em Lembretes pra você classificar.', ok: true },
  cancelled: { text: 'Conexão com o Google cancelada — nada foi alterado.', ok: false },
  error: { text: 'Não deu pra conectar o Google Calendar. Tente de novo em Lembretes.', ok: false },
}

export function AppShell() {
  const { profile } = useAuth()
  const { screen, setScreen } = useUi()
  const [searchParams, setSearchParams] = useSearchParams()
  const [gcalBanner, setGcalBanner] = useState<{ text: string; ok: boolean } | null>(null)

  useEffect(() => {
    const gcal = searchParams.get('gcal')
    if (!gcal) return
    const message = GCAL_MESSAGES[gcal]
    if (message) {
      setGcalBanner(message)
      setScreen('lembretes')
    }
    searchParams.delete('gcal')
    setSearchParams(searchParams, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Mandatory onboarding: a consultor can't use the rest of the app until
  // these are filled in (líder asked for this specifically, to have phone/
  // birth date/address for every consultor before January 1st) — overrides
  // whatever screen is selected, regardless of nav clicks.
  const cadastroRequired =
    profile?.role === 'consultor' && (!profile.phone || !profile.birth_date || !profile.address)

  return (
    <div className="min-h-screen bg-bg">
      <Header />
      {gcalBanner && (
        <div
          className="px-4 sm:px-7 py-2.5 text-[12.5px] font-semibold flex items-center justify-between gap-2"
          style={{ background: gcalBanner.ok ? '#E4F5EA' : '#FBE7E7', color: gcalBanner.ok ? '#1E7A46' : '#B23030' }}
        >
          <span>{gcalBanner.text}</span>
          <button type="button" onClick={() => setGcalBanner(null)} className="bg-transparent border-none text-inherit font-bold">
            ×
          </button>
        </div>
      )}
      <main className="px-4 sm:px-7 py-6 max-w-[1400px] mx-auto pb-16">
        {cadastroRequired ? (
          <CadastroPage />
        ) : (
          <>
            {screen === 'dashboard' && <DashboardPage />}
            {screen === 'equipe' && <EquipePage />}
            {screen === 'remuneracao' && <RemuneracaoPage />}
            {screen === 'lembretes' && <LembretesPage />}
            {screen === 'carteira' && <CarteiraPage />}
            {screen === 'hotlist' && <HotListPage />}
            {screen === 'funil' && <FunnelPage />}
            {screen === 'cadastro' && <CadastroPage />}
          </>
        )}
      </main>
      <TaskModal />
    </div>
  )
}
