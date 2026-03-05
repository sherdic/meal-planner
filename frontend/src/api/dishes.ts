import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from './client'

export interface DishIngredient {
  name: string
  quantity: number
  unit: string
  is_pantry_staple?: boolean
}

export interface Dish {
  dish_id: string
  name: string
  description?: string
  cuisine?: string
  servings: number
  prep_time_minutes?: number
  ingredients: DishIngredient[]
  instructions: string[]
  notes?: string
  calories_per_serving?: number
  protein_g?: number
  carbs_g?: number
  fat_g?: number
  calculated_calories?: number
  calculated_protein_g?: number
  calculated_carbs_g?: number
  calculated_fat_g?: number
  nutrition_matched_ingredients?: number
}

export function useDishes(cuisine?: string) {
  return useQuery({
    queryKey: ['dishes', cuisine],
    queryFn: async () => {
      const res = await apiClient.get('/dishes/', { params: cuisine ? { cuisine } : undefined })
      return res.data.dishes as Dish[]
    },
  })
}

export function useCreateDish() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Omit<Dish, 'dish_id'>) => {
      const res = await apiClient.post('/dishes/', data)
      return res.data as Dish
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dishes'] }),
  })
}

export function useUpdateDish() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Omit<Dish, 'dish_id'> }) => {
      const res = await apiClient.put(`/dishes/${id}`, data)
      return res.data as Dish
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dishes'] }),
  })
}

export function useDeleteDish() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.delete(`/dishes/${id}`)
      return res.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dishes'] }),
  })
}
