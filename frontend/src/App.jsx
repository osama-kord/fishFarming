import { useEffect, useState } from 'react'
import AppShell from './components/AppShell'
import Home from './screens/Home'
import CycleClose from './screens/CycleClose'
import Log from './screens/Log'
import Ponds from './screens/Ponds'
import Machines from './screens/Machines'
import Workers from './screens/Workers'
import Incidents from './screens/Incidents'
import Money from './screens/Money'
import Obligations from './screens/Obligations'
import BreakEven from './screens/BreakEven'
import Reports from './screens/Reports'
import Partner from './screens/Partner'
import Users from './screens/Users'
import Feed from './screens/Feed'
import Papers from './screens/Papers'
import Pond from './screens/Pond'
import Harvest from './screens/Harvest'
import Cash from './screens/Cash'
import Suppliers from './screens/Suppliers'
import Statement from './screens/Statement'
import Lists from './screens/Lists'
import Water from './screens/Water'
import Prices from './screens/Prices'
import Drying from './screens/Drying'
import Login from './screens/Login'
import { MOCK, onUnauthorized } from './lib/api'
import { showToast, ToastHost } from './components/ui'
import ErrorBoundary from './components/ErrorBoundary'

const SCREENS = {
  lists: Lists,
  home: Home, log: Log, close: CycleClose, ponds: Ponds,
  machines: Machines, workers: Workers, incidents: Incidents, money: Money,
  dues: Obligations, breakeven: BreakEven, reports: Reports, partner: Partner, users: Users, feed: Feed, papers: Papers,
  harvest: Harvest, cash: Cash, suppliers: Suppliers, water: Water, prices: Prices, dryings: Drying,
}

export default function App() {
  const [tab, setTab] = useState(new URLSearchParams(location.search).get('tab') || 'home')
  const [authed, setAuthed] = useState(MOCK || !!localStorage.getItem('ff_token'))
  useEffect(() => {
    onUnauthorized(() => { setAuthed(false); showToast('الجلسة انتهت، ادخل تاني', 'error') })
  }, [])
  if (!authed) return (<><Login onDone={() => setAuthed(true)} /><ToastHost /></>)
  const pondMatch = /^pond:(\d+)$/.exec(tab)
  const stmtMatch = /^statement:(.+)$/.exec(tab)
  const Screen = stmtMatch ? Statement : pondMatch ? Pond : (SCREENS[tab] || Home)
  const baseTab = pondMatch ? 'ponds' : stmtMatch ? 'money' : tab
  return (
    <AppShell tab={baseTab} onTab={setTab}>
      <ErrorBoundary key={tab}>
        {stmtMatch
          ? <Statement who={decodeURIComponent(stmtMatch[1])} onTab={setTab} />
          : pondMatch
            ? <Pond pondId={Number(pondMatch[1])} onTab={setTab} />
            : <Screen onOpen={() => setTab('close')} onTab={setTab} />}
      </ErrorBoundary>
    </AppShell>
  )
}
