import { ReactNode, useEffect, useState, useCallback } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuthenticator } from '@aws-amplify/ui-react'
import {
  CalendarDays, Heart, Coffee, Package, UtensilsCrossed,
  Star, Settings, LogOut, ShoppingBag, AlertTriangle, X, ChefHat, ShoppingCart,
  CheckCircle, Info,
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

// ── Toast system ────────────────────────────────────────────────────────────

interface Toast {
  id: string
  type: 'error' | 'success' | 'info'
  title: string
  message?: string
  detail?: string
}

let toastId = 0

export default function Layout({ children }: LayoutProps) {
  const { signOut } = useAuthenticator()
  const location = useLocation()
  const [toasts, setToasts] = useState<Toast[]>([])

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const addToast = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = `toast-${++toastId}`
    setToasts(prev => [...prev.slice(-2), { ...toast, id }]) // Keep max 3
    const timer = setTimeout(() => removeToast(id), 8_000)
    return () => clearTimeout(timer)
  }, [removeToast])

  // Listen for API errors
  useEffect(() => {
    function handleApiError(e: Event) {
      const detail = (e as CustomEvent).detail
      addToast({
        type: 'error',
        title: detail.status ? `Error ${detail.status}` : 'Request failed',
        message: detail.message,
        detail: detail.url,
      })
    }
    window.addEventListener('remy-api-error', handleApiError)
    return () => window.removeEventListener('remy-api-error', handleApiError)
  }, [addToast])

  // Listen for success events
  useEffect(() => {
    function handleSuccess(e: Event) {
      const detail = (e as CustomEvent).detail
      addToast({
        type: 'success',
        title: detail.title || 'Success',
        message: detail.message,
      })
    }
    window.addEventListener('remy-success', handleSuccess)
    return () => window.removeEventListener('remy-success', handleSuccess)
  }, [addToast])

  const currentPageLabel = NAV_ITEMS.find(n => location.pathname.startsWith(n.to))?.label || 'Calendar'

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Sidebar — desktop only */}
      <aside className="hidden md:flex flex-col w-64 bg-white border-r border-gray-200" role="navigation" aria-label="Main navigation">
        {/* Logo */}
        <div className="flex items-center gap-3 px-6 py-5 border-b border-gray-100">
          <img src="/remy_claude.png" alt="Remy" className="w-10 h-10 rounded-xl object-cover" />
          <div>
            <span className="text-xl font-bold text-gray-900">Remy</span>
            <span className="block text-[10px] text-gray-400 -mt-0.5 tracking-wide">MEAL PLANNER</span>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150',
                  isActive
                    ? 'bg-remy-50 text-remy-700 shadow-sm'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                )
              }
              aria-current={location.pathname === to ? 'page' : undefined}
            >
              <Icon size={18} aria-hidden="true" />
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
            <LogOut size={18} aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 flex flex-col overflow-hidden" role="main">
        {/* Mobile header */}
        <header className="md:hidden bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img src="/remy_claude.png" alt="Remy" className="w-8 h-8 rounded-lg object-cover" />
            <span className="text-lg font-bold text-gray-900">Remy</span>
          </div>
          <span className="text-sm font-medium text-gray-600">
            {currentPageLabel}
          </span>
        </header>

        {/* Page content */}
        <div className="flex-1 overflow-y-auto">
          {children}
        </div>

        {/* Mobile bottom nav — all items, horizontally scrollable */}
        <nav
          className="md:hidden bg-white border-t border-gray-200 py-1 safe-area-bottom"
          role="navigation"
          aria-label="Mobile navigation"
        >
          <div className="flex overflow-x-auto px-1 scrollbar-none">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  clsx(
                    'flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0',
                    isActive
                      ? 'text-remy-600'
                      : 'text-gray-400 active:text-gray-600'
                  )
                }
                aria-current={location.pathname === to ? 'page' : undefined}
              >
                {({ isActive }) => (
                  <>
                    <div className={clsx(
                      'p-1 rounded-lg transition-colors',
                      isActive && 'bg-remy-50'
                    )}>
                      <Icon size={20} aria-hidden="true" />
                    </div>
                    <span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      </main>

      {/* Toast stack */}
      <div
        className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-lg
                    flex flex-col-reverse gap-2 pointer-events-none"
        role="region"
        aria-label="Notifications"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={() => removeToast(toast.id)} />
        ))}
      </div>
    </div>
  )
}

// ── Toast Item ──────────────────────────────────────────────────────────────

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const config = {
    error: {
      bg: 'bg-red-900',
      icon: AlertTriangle,
      iconColor: 'text-red-300',
      textColor: 'text-red-200',
      detailColor: 'text-red-300',
      dismissColor: 'text-red-300 hover:text-white',
    },
    success: {
      bg: 'bg-remy-800',
      icon: CheckCircle,
      iconColor: 'text-remy-300',
      textColor: 'text-remy-200',
      detailColor: 'text-remy-300',
      dismissColor: 'text-remy-300 hover:text-white',
    },
    info: {
      bg: 'bg-gray-800',
      icon: Info,
      iconColor: 'text-blue-300',
      textColor: 'text-gray-300',
      detailColor: 'text-gray-400',
      dismissColor: 'text-gray-400 hover:text-white',
    },
  }[toast.type]

  const Icon = config.icon

  return (
    <div
      className={clsx(
        config.bg,
        'text-white rounded-xl shadow-xl px-4 py-3 flex items-start gap-3 pointer-events-auto animate-toast-in'
      )}
      role="alert"
    >
      <Icon size={16} className={clsx(config.iconColor, 'shrink-0 mt-0.5')} aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{toast.title}</p>
        {toast.message && (
          <p className={clsx('text-xs mt-0.5 break-words', config.textColor)}>{toast.message}</p>
        )}
        {toast.detail && (
          <p className={clsx('text-[10px] mt-0.5 font-mono truncate', config.detailColor)}>{toast.detail}</p>
        )}
      </div>
      <button onClick={onDismiss} className={clsx('shrink-0', config.dismissColor)} aria-label="Dismiss">
        <X size={14} />
      </button>
    </div>
  )
}
