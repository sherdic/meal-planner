import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './client'
import { getISOWeek, getYear } from 'date-fns'

export function currentWeekId(date = new Date()): string {
  const year = getYear(date)
  const week = getISOWeek(date)
  return `${year}-W${String(week).padStart(2, '0')}`
}

// ── Meal Plan ──────────────────────────────────────────────────────────────

export function useMealPlan(weekId: string) {
  return useQuery({
    queryKey: ['mealPlan', weekId],
    queryFn: async () => {
      const res = await apiClient.get(`/meals/plan/${weekId}`)
      return res.data
    },
  })
}

export function useGenerateMealPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (weekId: string) => {
      // Returns 202 immediately — generation runs in background (~30-60s)
      const res = await apiClient.post(`/meals/plan/${weekId}/generate`)
      return res.data as { status: string; week_id: string }
    },
    onSuccess: (_, weekId) => {
      // Poll every 15s for up to 3 minutes, stop once plan data appears
      let attempts = 0
      const maxAttempts = 12
      const interval = setInterval(async () => {
        attempts++
        try {
          await apiClient.get(`/meals/plan/${weekId}`)
          qc.invalidateQueries({ queryKey: ['mealPlan', weekId] })
          clearInterval(interval)
        } catch {
          // 404 means plan not ready yet — keep polling
          if (attempts >= maxAttempts) clearInterval(interval)
        }
      }, 15_000)
    },
  })
}

export function useUpdateMealSlot() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      weekId, day, slot, data,
    }: { weekId: string; day: string; slot: string; data: Record<string, unknown> }) => {
      const res = await apiClient.patch(`/meals/plan/${weekId}/${day}/${slot}`, data)
      return res.data
    },
    onSuccess: (_, { weekId }) => {
      qc.invalidateQueries({ queryKey: ['mealPlan', weekId] })
    },
  })
}

// ── Meals ──────────────────────────────────────────────────────────────────

export function useMeals(params?: { meal_type?: string; cuisine?: string }) {
  return useQuery({
    queryKey: ['meals', params],
    queryFn: async () => {
      const res = await apiClient.get('/meals/', { params })
      return res.data.meals as unknown[]
    },
  })
}

// ── Breakfasts ─────────────────────────────────────────────────────────────

export function useBreakfasts(scheduleType?: string) {
  return useQuery({
    queryKey: ['breakfasts', scheduleType],
    queryFn: async () => {
      const res = await apiClient.get('/meals/breakfasts/', {
        params: scheduleType ? { schedule_type: scheduleType } : undefined,
      })
      return res.data.breakfasts as unknown[]
    },
  })
}

export function useCreateBreakfast() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiClient.post('/meals/breakfasts/', data)
      return res.data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['breakfasts'] })
    },
  })
}

export function useUpdateBreakfast() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, unknown> }) => {
      const res = await apiClient.put(`/meals/breakfasts/${id}`, data)
      return res.data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['breakfasts'] })
    },
  })
}

export function useDeleteBreakfast() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.delete(`/meals/breakfasts/${id}`)
      return res.data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['breakfasts'] })
    },
  })
}
