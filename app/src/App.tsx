import { Route, Routes } from 'react-router'

import { AppShell } from './components/AppShell'
import BorrowReturn from './pages/BorrowReturn'
import DigitizationPlanner from './pages/DigitizationPlanner'
import SqlStudio from './pages/SqlStudio'
import StatusVisualization from './pages/StatusVisualization'

export default function App() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<SqlStudio />} />
        <Route path="/visualization" element={<StatusVisualization />} />
        <Route path="/borrow-return" element={<BorrowReturn />} />
        <Route path="/planner" element={<DigitizationPlanner />} />
      </Routes>
    </AppShell>
  )
}
