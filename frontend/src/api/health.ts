import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './client'

export function useHealthGoals() {
  return useQuery({
    queryKey: ['healthGoals'],
    queryFn: async () => {
      const res = await apiClient.get('/health/goals')
      return res.data
    },
  })
}

export function useUpdateHealthGoals() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiClient.put('/health/goals', data)
      return res.data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['healthGoals'] })
    },
  })
}

export function useWeightHistory(days = 30) {
  return useQuery({
    queryKey: ['weightHistory', days],
    queryFn: async () => {
      const res = await apiClient.get('/health/weight', { params: { days } })
      return res.data.entries as unknown[]
    },
  })
}

export function useLogWeight() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: { weight_lbs: number; date?: string }) => {
      const res = await apiClient.post('/health/weight', data)
      return res.data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['weightHistory'] })
    },
  })
}

export function useGarminStatus() {
  return useQuery({
    queryKey: ['garminStatus'],
    queryFn: async () => {
      const res = await apiClient.get('/health/garmin/status')
      return res.data
    },
  })
}

export function useTriggerGarminSync() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const res = await apiClient.post('/health/garmin/sync')
      return res.data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['garminStatus'] })
    },
  })
}
