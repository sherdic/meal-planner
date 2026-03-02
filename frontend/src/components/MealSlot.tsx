import { useState } from 'react'
import { RotateCcw, MoreVertical, Check, X, ChevronRight, Star, Users, Home, MapPin, Plus } from 'lucide-react'
import clsx from 'clsx'

interface DayScheduleInfo {
  home_for_lunch: boolean
  home_for_dinner: boolean
}

interface MealSlotProps {
  day: string
  slot: 'breakfast' | 'lunch' | 'dinner'
  meal?: {
    meal_id?: string
    meal_name?: string
    source?: string
    calories?: number
    protein_g?: number
    prep_time_minutes?: number
    is_cooked?: boolean
    is_skipped?: boolean
    servings?: number
  }
  weekId: string
  daySched?: DayScheduleInfo
  onReplan?: (day: string, slot: string) => void
  onMarkCooked?: (day: string, slot: string) => void
  onSkip?: (day: string, slot: string) => void
  onViewRecipe?: (day: string, slot: string) => void
  onRate?: (day: string, slot: string, rating: number) => void
  onChangeServings?: (day: string, slot: string, servings: number) => void
  onToggleSchedule?: (day: string, field: 'home_for_lunch' | 'home_for_dinner') => void
  onPickMeal?: (day: string, slot: string) => void
}

const SOURCE_STYLES: Record<string, string> = {
  hellofresh: 'meal-slot-hf',
  home_cooked: 'meal-slot-home',
  leftover: 'meal-slot-leftover',
  skip: 'meal-slot-skip',
}

const SOURCE_EMOJI: Record<string, string> = {
  hellofresh: '🟢',
  home_cooked: '🍳',
  leftover: '♻️',
  skip: '—',
  breakfast_list: '☀️',
}

export default function MealSlot({
  day, slot, meal, daySched, onReplan, onMarkCooked, onSkip, onViewRecipe, onRate,
  onChangeServings, onToggleSchedule, onPickMeal,
}: MealSlotProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [ratingOpen, setRatingOpen] = useState(false)
  const [hoverStar, setHoverStar] = useState(0)
  const [servingsPicker, setServingsPicker] = useState(false)
  const [servingsVal, setServingsVal] = useState(meal?.servings ?? 2)

  const source = meal?.source || 'empty'
  const slotStyle = SOURCE_STYLES[source] || 'bg-white'
  const emoji = SOURCE_EMOJI[source] || ''
  const mealName = meal?.meal_name || (slot === 'breakfast' ? 'Breakfast' : meal ? 'Planned' : 'No meal')
  const isEmpty = !meal

  // Determine home/away for this slot
  const schedField = slot === 'lunch' ? 'home_for_lunch' : slot === 'dinner' ? 'home_for_dinner' : null
  const isHome = schedField ? (daySched?.[schedField] ?? true) : true

  return (
    <div
      className={clsx(
        'relative border rounded-lg p-2.5 min-h-[60px] transition-colors',
        slotStyle,
        meal?.is_cooked && 'opacity-60',
        isEmpty && 'border-dashed border-gray-200 bg-gray-50',
      )}
    >
      {/* Meal info */}
      <div className="flex items-start justify-between gap-1">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            {emoji && <span className="text-xs flex-shrink-0">{emoji}</span>}
            <span className={clsx(
              'text-xs font-medium leading-tight',
              meal?.is_cooked ? 'line-through text-gray-400' : 'text-gray-800',
              isEmpty && 'text-gray-400 italic',
            )}>
              {meal?.is_cooked ? '✓ ' : ''}{mealName}
            </span>
          </div>

          {/* Nutrition mini-bar */}
          {meal && !meal.is_skipped && (meal.calories || meal.protein_g) && (
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              {meal.calories && (
                <span className="text-[10px] text-gray-500">{meal.calories} cal</span>
              )}
              {meal.protein_g && (
                <span className="text-[10px] text-gray-500">{meal.protein_g}g prot</span>
              )}
              {meal.prep_time_minutes && (
                <span className="text-[10px] text-gray-500">{meal.prep_time_minutes}m</span>
              )}
            </div>
          )}
        </div>

        {/* Pick meal button for empty slots */}
        {isEmpty && onPickMeal && (
          <button
            onClick={() => onPickMeal(day, slot)}
            className="flex-shrink-0 p-1 rounded hover:bg-gray-200 transition-colors"
            title="Add a meal"
          >
            <Plus size={13} className="text-gray-400" />
          </button>
        )}

        {/* Three-dot menu */}
        {meal && (
          <div className="relative flex-shrink-0">
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="p-1.5 rounded hover:bg-black/10 transition-colors"
            >
              <MoreVertical size={14} className="text-gray-400" />
            </button>

            {menuOpen && (
              <>
                {/* Backdrop — z-40 covers all page content cleanly */}
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                {/* Dropdown — z-50 sits above backdrop */}
                <div className="absolute right-0 top-7 z-50 bg-white border border-gray-200 rounded-lg shadow-lg py-1 w-52 text-sm">
                  {onViewRecipe && (
                    <button
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5"
                      onClick={() => { onViewRecipe(day, slot); setMenuOpen(false) }}
                    >
                      <ChevronRight size={14} /> View Recipe
                    </button>
                  )}
                  {!meal.is_cooked && onMarkCooked && (
                    <button
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-green-700"
                      onClick={() => { onMarkCooked(day, slot); setMenuOpen(false) }}
                    >
                      <Check size={14} /> Mark Cooked
                    </button>
                  )}
                  {onRate && meal.is_cooked && (
                    <button
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-amber-600"
                      onClick={() => { setRatingOpen(true); setMenuOpen(false) }}
                    >
                      <Star size={14} /> Rate Meal
                    </button>
                  )}
                  {onChangeServings && (
                    <button
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-gray-700"
                      onClick={() => { setServingsVal(meal.servings ?? 2); setServingsPicker(true); setMenuOpen(false) }}
                    >
                      <Users size={14} /> Change Servings
                      {meal.servings && <span className="ml-auto text-gray-400 text-xs">({meal.servings})</span>}
                    </button>
                  )}
                  {schedField && onToggleSchedule && (
                    <button
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-gray-700"
                      onClick={() => { onToggleSchedule(day, schedField); setMenuOpen(false) }}
                    >
                      {isHome ? <MapPin size={14} className="text-orange-500" /> : <Home size={14} className="text-blue-500" />}
                      {isHome ? `Mark Away for ${slot}` : `Mark Home for ${slot}`}
                    </button>
                  )}
                  {onReplan && (
                    <button
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-blue-700"
                      onClick={() => { onReplan(day, slot); setMenuOpen(false) }}
                    >
                      <RotateCcw size={14} /> Replan
                    </button>
                  )}
                  {onSkip && !meal.is_skipped && (
                    <button
                      className="w-full text-left px-4 py-2 hover:bg-gray-50 flex items-center gap-2.5 text-gray-500"
                      onClick={() => { onSkip(day, slot); setMenuOpen(false) }}
                    >
                      <X size={14} /> Skip
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Servings picker */}
      {servingsPicker && onChangeServings && (
        <div className="absolute inset-x-0 bottom-0 z-30 bg-white border border-blue-200 rounded-lg p-2.5 shadow-lg">
          <p className="text-[10px] text-gray-500 mb-1.5">Servings:</p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setServingsVal(v => Math.max(1, v - 1))}
              className="w-7 h-7 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold flex items-center justify-center"
            >−</button>
            <span className="text-sm font-semibold w-6 text-center">{servingsVal}</span>
            <button
              onClick={() => setServingsVal(v => v + 1)}
              className="w-7 h-7 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold flex items-center justify-center"
            >+</button>
            <button
              onClick={() => { onChangeServings(day, slot, servingsVal); setServingsPicker(false) }}
              className="ml-auto text-xs bg-remy-600 text-white rounded-md px-2.5 py-1.5 hover:bg-remy-700"
            >Save</button>
            <button onClick={() => setServingsPicker(false)} className="text-gray-300 hover:text-gray-500">
              <X size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Inline star rating popup */}
      {ratingOpen && onRate && (
        <div className="absolute inset-x-0 bottom-0 z-30 bg-white border border-amber-200 rounded-lg p-2 shadow-lg">
          <p className="text-[10px] text-gray-500 mb-1.5">Rate this meal:</p>
          <div className="flex items-center justify-between">
            <div className="flex gap-0.5">
              {[1, 2, 3, 4, 5].map((s) => (
                <button
                  key={s}
                  onMouseEnter={() => setHoverStar(s)}
                  onMouseLeave={() => setHoverStar(0)}
                  onClick={() => { onRate(day, slot, s); setRatingOpen(false); setHoverStar(0) }}
                  className="p-0.5"
                >
                  <Star
                    size={16}
                    className={s <= (hoverStar || 0) ? 'text-amber-400' : 'text-gray-200'}
                    fill={s <= (hoverStar || 0) ? 'currentColor' : 'none'}
                  />
                </button>
              ))}
            </div>
            <button onClick={() => setRatingOpen(false)} className="text-gray-300 hover:text-gray-500 ml-2">
              <X size={12} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
