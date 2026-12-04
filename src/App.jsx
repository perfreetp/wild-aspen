import { Navigate, Route, Routes } from 'react-router-dom'
import { useData } from './store/AppDataContext'
import AppLayout from './components/AppLayout'
import { PageLoading } from './components/Common'
import LeaderBoard from './pages/LeaderBoard'
import PlanEditor from './pages/PlanEditor'
import PlanDetail from './pages/PlanDetail'
import ExportPage from './pages/ExportPage'
import SupplierTasks from './pages/SupplierTasks'
import QuoteEditor from './pages/QuoteEditor'
import ReviewQueue from './pages/ReviewQueue'
import CompareReview from './pages/CompareReview'

/** 根路径按当前身份落到对应工作台 */
function RoleHome() {
  const { user, loading } = useData()
  if (loading || !user) return <PageLoading />
  if (user.role === 'supplier') return <Navigate to="/supplier/tasks" replace />
  if (user.role === 'director') return <Navigate to="/review" replace />
  return <Navigate to="/plans" replace />
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<RoleHome />} />
        <Route path="/plans" element={<LeaderBoard />} />
        <Route path="/plans/new" element={<PlanEditor />} />
        <Route path="/plans/:id/edit" element={<PlanEditor />} />
        <Route path="/plans/:id" element={<PlanDetail />} />
        <Route path="/plans/:id/export/:versionId" element={<ExportPage />} />
        <Route path="/supplier/tasks" element={<SupplierTasks />} />
        <Route path="/supplier/quote/:versionId" element={<QuoteEditor />} />
        <Route path="/review" element={<ReviewQueue />} />
        <Route path="/review/compare/:versionId" element={<CompareReview />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
