import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './client'

export interface HFMeal {
  name: string
  meal_id?: string
  status: 'pending' | 'cooked' | 'skipped'
}

export interface HFFreeItem {
  name: string
  meal_type: 'breakfast' | 'lunch' | 'snack' | 'dessert' | 'other'
  status: 'pending' | 'used' | 'skipped'
}

export interface HFBox {
  delivery_date: string
  status: 'upcoming' | 'delivered' | 'done'
  meals: HFMeal[]
  free_item?: HFFreeItem
  notes?: string
  pending_count?: number
  cooked_count?: number
}

export function useHFBoxes() {
  return useQuery<{ boxes: HFBox[] }>({
    queryKey: ['hf-boxes'],
    queryFn: async () => (await apiClient.get('/hellofresh/boxes')).data,
    staleTime: 30_000,
  })
}

export function useCreateHFBox() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (box: Omit<HFBox, 'pending_count' | 'cooked_count'>) =>
      (await apiClient.post('/hellofresh/boxes', box)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hf-boxes'] }),
  })
}

export function useUpdateHFBox() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ delivery_date, box }: { delivery_date: string; box: Partial<HFBox> }) =>
      (await apiClient.put(`/hellofresh/boxes/${delivery_date}`, box)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hf-boxes'] }),
  })
}

export function useUpdateHFBoxStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ delivery_date, status }: { delivery_date: string; status: string }) =>
      (await apiClient.patch(`/hellofresh/boxes/${delivery_date}/status`, { status })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hf-boxes'] }),
  })
}

export function useUpdateHFMealStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      delivery_date,
      meal_index,
      status,
    }: {
      delivery_date: string
      meal_index: number
      status: string
    }) =>
      (
        await apiClient.patch(`/hellofresh/boxes/${delivery_date}/meals/${meal_index}`, { status })
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hf-boxes'] }),
  })
}

export function useUpdateHFFreeItemStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ delivery_date, status }: { delivery_date: string; status: string }) =>
      (await apiClient.patch(`/hellofresh/boxes/${delivery_date}/free-item`, { status })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hf-boxes'] }),
  })
}

export function useDeleteHFBox() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (delivery_date: string) =>
      (await apiClient.delete(`/hellofresh/boxes/${delivery_date}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hf-boxes'] }),
  })
}
