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

// Handle auth errors
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Token expired — Amplify will handle refresh
      window.location.href = '/'
    }
    return Promise.reject(error)
  }
)
