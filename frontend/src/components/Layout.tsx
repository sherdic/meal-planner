import { ReactNode, useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuthenticator } from '@aws-amplify/ui-react'
import {
  CalendarDays, Heart, Coffee, Package, UtensilsCrossed,
  Star, Settings, LogOut, ShoppingBag, AlertTriangle, X, ChefHat, ShoppingCart
} from 'lucide-react'
import clsx from 'clsx'

const NAV_ITEMS = [
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/health', label: 'Health', icon: Heart },
  { to: '/meals', label: 'Meals', icon: UtensilsCrossed },
  { to: '/dishes', label: 'Dishes', icon: ChefHat },
  { to: '/breakfasts', label: 'Breakfasts', icon: Coffee },
  { to: '/kroger', label: 'Kroger', icon: ShoppingCart },
  { to: '/hellofresh', label: 'HelloFresh', icon: ShoppingBag },
  { to: '/inventory', label: 'Inventory', icon: Package },
  { to: '/ratings', label: 'Ratings', icon: Star },
  { to: '/settings', label: 'Settings', icon: Settings },
]

interface LayoutProps {
  children: ReactNode
}

export default function Layout({ children }: LayoutProps) {
  const { signOut } = useAuthenticator()
  const location = useLocation()
  const [apiError, setApiError] = useState<{ message: string; status?: number; url?: string } | null>(null)

  useEffect(() => {
    function handleApiError(e: Event) {
      const detail = (e as CustomEvent).detail
      setApiError(detail)
      // Auto-dismiss after 10 seconds
      const t = setTimeout(() => setApiError(null), 10_000)
      return () => clearTimeout(t)
    }
    window.addEventListener('remy-api-error', handleApiError)
    return () => window.removeEventListener('remy-api-error', handleApiError)
  }, [])

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar — desktop only */}
      <aside className="hidden md:flex flex-col w-64 bg-white border-r border-gray-200">
        {/* Logo */}
        <div className="flex items-center gap-3 px-6 py-5 border-b border-gray-100">
          <img src="/remy_claude.png" alt="Remy" className="w-10 h-10 rounded-xl object-cover" />
          <span className="text-xl font-bold text-gray-900">Remy</span>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-remy-50 text-remy-700'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                )
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>

        {/* Sign out */}
        <div className="px-3 py-4 border-t border-gray-100">
          <button
            onClick={signOut}
            className="flex items-center gap-3 px-3 py-2.5 w-full rounded-lg text-sm font-medium
                       text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-colors"
          >
            <LogOut size={18} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Mobile header */}
        <header className="md:hidden bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img src="/remy_claude.png" alt="Remy" className="w-8 h-8 rounded-lg object-cover" />
            <span className="text-lg font-bold text-gray-900">Remy</span>
          </div>
          <span className="text-sm font-medium text-gray-600 capitalize">
            {location.pathname.replace('/', '') || 'Calendar'}
          </span>
        </header>

        {/* Page content */}
        <div className="flex-1 overflow-y-auto">
          {children}
        </div>

        {/* Mobile bottom nav — all items, horizontally scrollable */}
        <nav className="md:hidden bg-white border-t border-gray-200 py-1 safe-area-bottom">
          <div className="flex overflow-x-auto px-1" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  clsx(
                    'flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0',
                    isActive ? 'text-remy-600' : 'text-gray-500'
                  )
                }
              >
                <Icon size={20} />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </main>

      {/* Global API error toast */}
      {apiError && (
        <div className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-lg">
          <div className="bg-red-900 text-white rounded-xl shadow-xl px-4 py-3 flex items-start gap-3">
            <AlertTriangle size={16} className="text-red-300 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">
                {apiError.status ? `Error ${apiError.status}` : 'Request failed'}
              </p>
              <p className="text-xs text-red-200 mt-0.5 break-words">{apiError.message}</p>
              {apiError.url && (
                <p className="text-[10px] text-red-300 mt-0.5 font-mono truncate">{apiError.url}</p>
              )}
            </div>
            <button onClick={() => setApiError(null)} className="shrink-0 text-red-300 hover:text-white">
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
