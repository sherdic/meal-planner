import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Authenticator } from '@aws-amplify/ui-react'
import '@aws-amplify/ui-react/styles.css'
import Layout from './components/Layout'
import { PageSkeleton, CalendarSkeleton } from './components/Skeleton'

// Lazy-loaded route components for code splitting
const Calendar = lazy(() => import('./pages/Calendar'))
const HealthGoals = lazy(() => import('./pages/HealthGoals'))
const Breakfasts = lazy(() => import('./pages/Breakfasts'))
const Meals = lazy(() => import('./pages/Meals'))
const Inventory = lazy(() => import('./pages/Inventory'))
const Preferences = lazy(() => import('./pages/Preferences'))
const Ratings = lazy(() => import('./pages/Ratings'))
const Settings = lazy(() => import('./pages/Settings'))
const HelloFresh = lazy(() => import('./pages/HelloFresh'))
const Dishes = lazy(() => import('./pages/Dishes'))
const Kroger = lazy(() => import('./pages/Kroger'))

function PageWrapper({ children, fallback }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  return (
    <Suspense fallback={fallback || <PageSkeleton />}>
      <div className="page-enter">
        {children}
      </div>
    </Suspense>
  )
}

function AuthenticatedApp() {
  const location = useLocation()
  return (
    <Layout>
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<Navigate to="/calendar" replace />} />
        <Route path="/calendar" element={<PageWrapper fallback={<CalendarSkeleton />}><Calendar /></PageWrapper>} />
        <Route path="/health" element={<PageWrapper><HealthGoals /></PageWrapper>} />
        <Route path="/breakfasts" element={<PageWrapper><Breakfasts /></PageWrapper>} />
        <Route path="/meals" element={<PageWrapper><Meals /></PageWrapper>} />
        <Route path="/inventory" element={<PageWrapper><Inventory /></PageWrapper>} />
        <Route path="/preferences" element={<PageWrapper><Preferences /></PageWrapper>} />
        <Route path="/ratings" element={<PageWrapper><Ratings /></PageWrapper>} />
        <Route path="/settings" element={<PageWrapper><Settings /></PageWrapper>} />
        <Route path="/hellofresh" element={<PageWrapper><HelloFresh /></PageWrapper>} />
        <Route path="/dishes" element={<PageWrapper><Dishes /></PageWrapper>} />
        <Route path="/kroger" element={<PageWrapper><Kroger /></PageWrapper>} />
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
