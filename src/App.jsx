import { Routes, Route, Navigate } from 'react-router-dom'
import { useEffect } from 'react'
import Layout from './components/Layout.jsx'
import CalendarPage from './pages/CalendarPage.jsx'
import PlanPage from './pages/PlanPage.jsx'
import LedgerPage from './pages/LedgerPage.jsx'
import ConflictsPage from './pages/ConflictsPage.jsx'
import { useCalendarStore } from './store/useCalendarStore.js'

export default function App() {
  const init = useCalendarStore((s) => s.init)
  const initLoaded = useCalendarStore((s) => s.initLoaded)

  useEffect(() => {
    init().catch((err) => console.error('初始化失败', err))
  }, [init])

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Navigate to="/calendar" replace />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/plan" element={<PlanPage />} />
        <Route path="/ledger" element={<LedgerPage />} />
        <Route path="/conflicts" element={<ConflictsPage />} />
        <Route path="*" element={<Navigate to="/calendar" replace />} />
      </Route>
    </Routes>
  )
}
