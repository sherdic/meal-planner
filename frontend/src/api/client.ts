/**
 * API client with Cognito JWT auth.
 * Automatically attaches the current user's access token to all requests.
 */
import axios from 'axios'
import { fetchAuthSession } from 'aws-amplify/auth'

const API_BASE = import.meta.env.VITE_API_URL || ''

export const apiClient = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 30000,
})

// Attach JWT token to every request
apiClient.interceptors.request.use(async (config) => {
  try {
    const session = await fetchAuthSession()
    const token = session.tokens?.accessToken?.toString()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  } catch {
    // User not authenticated — request will fail with 401
  }
  return config
})

// Handle auth errors + dispatch global error events
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    if (status === 401) {
      // Token expired — Amplify will handle refresh
      window.location.href = '/'
    } else {
      // Dispatch a global error event so any error toast can pick it up
      const detail = error.response?.data?.detail
      let message: string
      if (typeof detail === 'string') {
        message = detail
      } else if (Array.isArray(detail)) {
        message = detail.map((d: { msg?: string }) => d.msg || JSON.stringify(d)).join('; ')
      } else if (status === 502 || status === 503) {
        message = 'API Gateway / Lambda error — function may be cold-starting'
      } else if (status === 504) {
        message = 'Request timed out (API Gateway 29s limit)'
      } else if (status === 500) {
        message = 'Internal server error — check Lambda logs'
      } else {
        message = error.message || 'An unknown error occurred'
      }
      window.dispatchEvent(new CustomEvent('remy-api-error', {
        detail: { message, status, url: error.config?.url },
      }))
    }
    return Promise.reject(error)
  }
)
