import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuthenticator, Authenticator } from '@aws-amplify/ui-react'
import '@aws-amplify/ui-react/styles.css'
import Layout from './components/Layout'
import Calendar from './pages/Calendar'
import HealthGoals from './pages/HealthGoals'
import Breakfasts from './pages/Breakfasts'
import Inventory from './pages/Inventory'
import Preferences from './pages/Preferences'
import Ratings from './pages/Ratings'
import Settings from './pages/Settings'

function AuthenticatedApp() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/calendar" replace />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/health" element={<HealthGoals />} />
        <Route path="/breakfasts" element={<Breakfasts />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/preferences" element={<Preferences />} />
        <Route path="/ratings" element={<Ratings />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/calendar" replace />} />
      </Routes>
    </Layout>
  )
}

export default function App() {
  return (
    <Authenticator
      hideSignUp={true}
      components={{
        Header() {
          return (
            <div className="flex flex-col items-center pt-8 pb-4">
              <div className="w-16 h-16 bg-remy-600 rounded-2xl flex items-center justify-center mb-3">
                <span className="text-white text-2xl font-bold">R</span>
              </div>
              <h1 className="text-2xl font-bold text-gray-900">Remy</h1>
              <p className="text-gray-500 text-sm mt-1">Your meal planning assistant</p>
            </div>
          )
        },
      }}
    >
      {() => <AuthenticatedApp />}
    </Authenticator>
  )
}
