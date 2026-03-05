import { Routes, Route, Navigate } from 'react-router-dom'
import { Authenticator } from '@aws-amplify/ui-react'
import '@aws-amplify/ui-react/styles.css'
import Layout from './components/Layout'
import Calendar from './pages/Calendar'
import HealthGoals from './pages/HealthGoals'
import Breakfasts from './pages/Breakfasts'
import Meals from './pages/Meals'
import Inventory from './pages/Inventory'
import Preferences from './pages/Preferences'
import Ratings from './pages/Ratings'
import Settings from './pages/Settings'
import HelloFresh from './pages/HelloFresh'
import Dishes from './pages/Dishes'
import Kroger from './pages/Kroger'

function AuthenticatedApp() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/calendar" replace />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/health" element={<HealthGoals />} />
        <Route path="/breakfasts" element={<Breakfasts />} />
        <Route path="/meals" element={<Meals />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/preferences" element={<Preferences />} />
        <Route path="/ratings" element={<Ratings />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/hellofresh" element={<HelloFresh />} />
        <Route path="/dishes" element={<Dishes />} />
        <Route path="/kroger" element={<Kroger />} />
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
              <img
                src="/icons/icon-192.png"
                alt="Remy"
                className="w-16 h-16 rounded-2xl mb-3 object-cover shadow-sm"
              />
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
