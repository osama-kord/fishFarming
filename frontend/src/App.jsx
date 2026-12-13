import { useEffect, useState } from 'react'
import AppShell from './components/AppShell'
import Home from './screens/Home'
import CycleClose from './screens/CycleClose'
import Log from './screens/Log'
import Quick from './screens/Quick'
import Ponds from './screens/Ponds'
import Machines from './screens/Machines'
import Workers from './screens/Workers'
import Incidents from './screens/Incidents'
import Money from './screens/Money'
import Obligations from './screens/Obligations'
import FarmExpenses from './screens/FarmExpenses'
import { applyFontLevel, savedFontLevel } from './lib/fontScale'
import BreakEven from './screens/BreakEven'
import RiskMap from './screens/RiskMap'
import Reports from './screens/Reports'
import Partner from './screens/Partner'
import Users from './screens/Users'
import Settings from './screens/Settings'
import Feed from './screens/Feed'
import Papers from './screens/Papers'
import Pond from './screens/Pond'
import Harvest from './screens/Harvest'
import Cash from './screens/Cash'
import People, { Person } from './screens/People'
import Suppliers from './screens/Suppliers'
import Statement from './screens/Statement'
import Lists from './screens/Lists'
import Water from './screens/Water'
import Prices from './screens/Prices'
import Drying from './screens/Drying'
import Summary from './screens/Summary'
import Login from './screens/Login'
import { MOCK, onUnauthorized } from './lib/api'
import { showToast, ToastHost } from './components/ui'
import ErrorBoundary from './components/ErrorBoundary'
import { onChallenge } from './lib/api'

// لو الاستضافة ردّت بصفحة تحقق بدل البيانات، وده حصل بعد ما التحميل التلقائي اتعمل
// قريب، بنقف هنا برسالة واضحة وزرار تحديث بدل رسالة شبكة عامة.
function ChallengeScreen({ onReload }) {
  return (
    <div dir="rtl" className="grid min-h-dvh place-items-center bg-paper p-6">
      <div className="w-full max-w-sm light-island rounded-2xl border border-line bg-white p-6 text-center">
        <div className="text-lg font-bold text-ink">الموقع طلب تحقق</div>
        <p className="mt-2 text-[1rem] leading-6 text-ink-2">اضغط لتحديث الصفحة. اللي كنت بتكتبه محفوظ وهيرجع لك.</p>
        <button onClick={onReload} className="mt-4 w-full rounded-xl bg-deep px-4 py-3 font-bold text-white">حدّث الصفحة</button>
      </div>
    </div>
  )
}

const SCREENS = {
  lists: Lists,
  home: Home, log: Log, quick: Quick, close: CycleClose, ponds: Ponds,
  machines: Machines, workers: Workers, incidents: Incidents, money: Money,
  dues: Obligations, farmexp: FarmExpenses, breakeven: BreakEven, riskmap: RiskMap, reports: Reports, partner: Partner, users: Users, settings: Settings, feed: Feed, papers: Papers,
  harvest: Harvest, cash: Cash, people: People, suppliers: Suppliers, water: Water, prices: Prices, dryings: Drying,
  summary: Summary,
}

export default function App() {
  const [tab, setTab] = useState(new URLSearchParams(location.search).get('tab') || 'home')
  // حجم الخط: بيتطبق قبل أي رندر، والاختيار محفوظ على الجهاز
  useEffect(() => { applyFontLevel(savedFontLevel()) }, [])
  const [authed, setAuthed] = useState(MOCK || !!localStorage.getItem('ff_token'))
  const [challenge, setChallenge] = useState(false)
  useEffect(() => {
    onUnauthorized(() => { setAuthed(false); showToast('الجلسة انتهت، ادخل تاني', 'error') })
    onChallenge(() => setChallenge(true))
  }, [])
  if (challenge) return <ChallengeScreen onReload={() => { try { sessionStorage.removeItem('ff_challenge_reload') } catch { /* ignore */ } location.reload() }} />
  if (!authed) return (<><Login onDone={() => setAuthed(true)} /><ToastHost /></>)
  const pondMatch = /^pond:(\d+)$/.exec(tab)
  const stmtMatch = /^statement:(.+)$/.exec(tab)
  const personMatch = /^person:(.+)$/.exec(tab)
  const Screen = stmtMatch ? Statement : personMatch ? Person : pondMatch ? Pond : (SCREENS[tab] || Home)
  const baseTab = pondMatch ? 'ponds' : personMatch ? 'people' : stmtMatch ? 'money' : tab
  return (
    <AppShell tab={baseTab} onTab={setTab}>
      <ErrorBoundary key={tab}>
        {personMatch
          ? <Person who={decodeURIComponent(personMatch[1])} onTab={setTab} />
          : stmtMatch
          ? <Statement who={decodeURIComponent(stmtMatch[1])} onTab={setTab} />
          : pondMatch
            ? <Pond pondId={Number(pondMatch[1])} onTab={setTab} />
            : <Screen onOpen={() => setTab('close')} onTab={setTab} />}
      </ErrorBoundary>
    </AppShell>
  )
}
