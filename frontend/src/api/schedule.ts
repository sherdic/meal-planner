/**
 * Schedule API hooks — weekly schedule configuration.
 *
 * The schedule tracks which days the user is home for lunch/dinner
 * and how many guests to expect. This drives meal plan slot inclusion.
 */
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './client'

export interface DaySchedule {
  home_for_lunch: boolean
  home_for_dinner: boolean
  lunch_guest_count: number
  dinner_guest_count: number
  dinner_servings?: number  // undefined = use profile default
  lunch_servings?: number   // undefined = use profile default
  notes?: string
}

export interface WeekSchedule {
  week_id: string
  days: Record<string, DaySchedule>
  is_default?: boolean
}

// ── Week Schedule ──────────────────────────────────────────────────────────

export function useWeekSchedule(weekId: string) {
  return useQuery({
    queryKey: ['schedule', weekId],
    queryFn: async () => {
      const res = await apiClient.get(`/schedule/${weekId}`)
      return res.data as WeekSchedule
    },
  })
}

export function useUpdateWeekSchedule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ weekId, days }: { weekId: string; days: Record<string, DaySchedule> }) => {
      const res = await apiClient.put(`/schedule/${weekId}`, { days })
      return res.data
    },
    onSuccess: (_, { weekId }) => {
      qc.invalidateQueries({ queryKey: ['schedule', weekId] })
    },
  })
}

export function useUpdateDaySchedule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      weekId,
      day,
      schedule,
    }: {
      weekId: string
      day: string
      schedule: DaySchedule
    }) => {
      const res = await apiClient.patch(`/schedule/${weekId}/${day}`, schedule)
      return res.data
    },
    onSuccess: (_, { weekId }) => {
      qc.invalidateQueries({ queryKey: ['schedule', weekId] })
    },
  })
}

// ── Default Schedule ───────────────────────────────────────────────────────

export function useDefaultSchedule() {
  return useQuery({
    queryKey: ['schedule', 'defaults'],
    queryFn: async () => {
      const res = await apiClient.get('/schedule/defaults/')
      return (res.data.defaults || {}) as Record<string, DaySchedule>
    },
  })
}

export function useUpdateDefaultSchedule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (days: Record<string, DaySchedule>) => {
      const res = await apiClient.put('/schedule/defaults/', { days })
      return res.data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedule', 'defaults'] })
    },
  })
}
