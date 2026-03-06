/**
 * RecipeCard — modal that shows full recipe details for a meal plan slot.
 *
 * Displays: meal name, source badge, nutrition facts, ingredients list,
 * step-by-step recipe, and tips. Fetched lazily from the meal plan data.
 */
import { X, Clock, Users, ChevronRight } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '../api/client'

interface RecipeCardProps {
  weekId: string
  day: string
  slot: string
  onClose: () => void
}

interface Meal {
  meal_name?: string
  meal_id?: string
  source?: string
  cuisine?: string
  calories?: number
  protein_g?: number
  carbs_g?: number
  fat_g?: number
  prep_time_minutes?: number
  servings?: number
  ingredients?: Array<{ name: string; quantity?: string | number; unit?: string }>
  recipe_steps?: string[]
  recipe_tips?: string
  notes?: string
}

const SOURCE_LABELS: Record<string, string> = {
  hellofresh: 'HelloFresh',
  home_cooked: 'Home Cooked',
  leftover: 'Leftover',
  breakfast_list: 'Breakfast',
  skip: 'Skipped',
}

const SOURCE_COLORS: Record<string, string> = {
  hellofresh: 'bg-green-100 text-green-800',
  home_cooked: 'bg-blue-100 text-blue-800',
  leftover: 'bg-amber-100 text-amber-800',
  breakfast_list: 'bg-yellow-100 text-yellow-800',
}

function NutritionPill({ label, value, unit }: { label: string; value?: number; unit: string }) {
  if (!value) return null
  return (
    <div className="flex flex-col items-center bg-gray-50 rounded-lg px-3 py-2 min-w-[64px]">
      <span className="text-xs text-gray-500">{label}</span>
      <span className="text-sm font-semibold text-gray-900">{Math.round(value)}{unit}</span>
    </div>
  )
}

export default function RecipeCard({ weekId, day, slot, onClose }: RecipeCardProps) {
  // First fetch the meal plan slot to get meal details
  const { data: slotData, isLoading } = useQuery({
    queryKey: ['mealSlot', weekId, day, slot],
    queryFn: async () => {
      // The meal plan response has nested days → slot data
      const res = await apiClient.get(`/meals/plan/${weekId}`)
      const slotMeal = res.data?.days?.[day]?.[slot]
      return slotMeal as Meal | undefined
    },
  })

  // If we have a meal_id, fetch full meal definition for recipe steps
  const { data: mealDef } = useQuery({
    queryKey: ['meal', slotData?.meal_id],
    enabled: !!slotData?.meal_id,
    queryFn: async () => {
      const res = await apiClient.get(`/meals/${slotData!.meal_id}`)
      return res.data as Meal
    },
  })

  // Merge slot data with full meal definition (slot has nutrition, def has steps)
  const meal: Meal = { ...slotData, ...mealDef }

  const source = meal.source || ''
  const sourceLabel = SOURCE_LABELS[source] || source
  const sourceBadgeClass = SOURCE_COLORS[source] || 'bg-gray-100 text-gray-700'

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={meal.meal_name || 'Recipe details'}>
      {/* Backdrop */}
      <div className="modal-backdrop" onClick={onClose} />

      {/* Modal */}
      <div className="modal-panel w-full sm:w-[560px] sm:max-w-[90vw]
                      max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-start justify-between z-10">
          <div className="flex-1 pr-4">
            <div className="flex items-center gap-2 mb-1">
              {source && (
                <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${sourceBadgeClass}`}>
                  {sourceLabel}
                </span>
              )}
              {meal.cuisine && (
                <span className="text-xs text-gray-400 capitalize">{meal.cuisine}</span>
              )}
            </div>
            <h2 className="text-lg font-bold text-gray-900 leading-tight">
              {meal.meal_name || `${slot.charAt(0).toUpperCase() + slot.slice(1)} — ${day.charAt(0).toUpperCase() + day.slice(1)}`}
            </h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors flex-shrink-0">
            <X size={18} className="text-gray-500" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-5">
          {isLoading && (
            <div className="flex justify-center py-8 text-gray-400">
              <div className="w-6 h-6 border-2 border-remy-600 border-t-transparent rounded-full animate-spin" />
            </div>
          )}

          {!isLoading && (
            <>
              {/* Quick stats */}
              <div className="flex flex-wrap gap-2">
                {meal.prep_time_minutes && (
                  <div className="flex items-center gap-1.5 text-xs text-gray-600 bg-gray-50 px-3 py-1.5 rounded-full">
                    <Clock size={13} className="text-gray-400" />
                    {meal.prep_time_minutes} min
                  </div>
                )}
                {meal.servings && (
                  <div className="flex items-center gap-1.5 text-xs text-gray-600 bg-gray-50 px-3 py-1.5 rounded-full">
                    <Users size={13} className="text-gray-400" />
                    {meal.servings} serving{meal.servings !== 1 ? 's' : ''}
                  </div>
                )}
              </div>

              {/* Nutrition */}
              {(meal.calories || meal.protein_g || meal.carbs_g || meal.fat_g) && (
                <div>
                  <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                    Nutrition per serving
                  </h3>
                  <div className="flex gap-2 flex-wrap">
                    <NutritionPill label="Calories" value={meal.calories} unit="" />
                    <NutritionPill label="Protein" value={meal.protein_g} unit="g" />
                    <NutritionPill label="Carbs" value={meal.carbs_g} unit="g" />
                    <NutritionPill label="Fat" value={meal.fat_g} unit="g" />
                  </div>
                </div>
              )}

              {/* Ingredients */}
              {meal.ingredients && meal.ingredients.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                    Ingredients
                  </h3>
                  <ul className="space-y-1.5">
                    {meal.ingredients.map((ing, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                        <span className="text-remy-500 mt-0.5 flex-shrink-0">•</span>
                        <span>
                          {ing.quantity && ing.unit
                            ? `${ing.quantity} ${ing.unit} ${ing.name}`
                            : ing.quantity
                            ? `${ing.quantity} ${ing.name}`
                            : ing.name}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Recipe steps */}
              {meal.recipe_steps && meal.recipe_steps.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">
                    Instructions
                  </h3>
                  <ol className="space-y-3">
                    {meal.recipe_steps.map((step, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="flex-shrink-0 w-6 h-6 rounded-full bg-remy-600 text-white
                                         text-xs font-bold flex items-center justify-center mt-0.5">
                          {i + 1}
                        </span>
                        <p className="text-sm text-gray-700 leading-relaxed">{step}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Tips */}
              {meal.recipe_tips && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
                  <p className="text-xs font-semibold text-amber-800 mb-1">💡 Tip</p>
                  <p className="text-sm text-amber-900">{meal.recipe_tips}</p>
                </div>
              )}

              {/* Notes */}
              {meal.notes && (
                <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
                  <p className="text-xs font-semibold text-gray-600 mb-1">Notes</p>
                  <p className="text-sm text-gray-700">{meal.notes}</p>
                </div>
              )}

              {/* No recipe data */}
              {!meal.ingredients?.length && !meal.recipe_steps?.length && !isLoading && (
                <div className="text-center py-6 text-gray-400">
                  <ChevronRight size={28} className="mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No recipe details available for this meal.</p>
                  {source === 'hellofresh' && (
                    <p className="text-xs mt-1 text-gray-400">Check your HelloFresh app for the full recipe card.</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
