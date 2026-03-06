import { useState } from 'react'
import { format, addDays, startOfISOWeek } from 'date-fns'
import { ChevronLeft, ChevronRight, RefreshCw, Plus, Loader2, UtensilsCrossed, Coffee, CalendarCheck, Search, X, ChefHat } from 'lucide-react'
import { useWeekStore } from '../store/weekStore'
import { useMealPlan, useGenerateMealPlan } from '../api/meals'
import { useHealthGoals } from '../api/health'
import { useWeekSchedule, useUpdateDaySchedule, type DaySchedule } from '../api/schedule'
import { apiClient } from '../api/client'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import MealSlot from '../components/MealSlot'
import NutritionBar from '../components/NutritionBar'
import ReplanModal from '../components/ReplanModal'
import RecipeCard from '../components/RecipeCard'
import clsx from 'clsx'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const SLOTS = ['breakfast', 'lunch', 'dinner'] as const

function getDayDates(weekStart: Date): Date[] {
  return DAYS.map((_, i) => addDays(weekStart, i))
}

interface ReplanState {
  open: boolean
  day?: string
  slot?: string
  scope?: 'single' | 'day' | 'remainder' | 'full_week'
}

interface RecipeState {
  open: boolean
  day?: string
  slot?: string
}

interface PickMealState {
  open: boolean
  day?: string
  slot?: string
}

export default function Calendar() {
  const { weekId, currentDate, nextWeek, prevWeek, goToToday } = useWeekStore()
  const { data: plan, isLoading } = useMealPlan(weekId)
  const { data: goals } = useHealthGoals()
  const { data: weekSchedule } = useWeekSchedule(weekId)
  const updateDaySchedule = useUpdateDaySchedule()
  const generatePlan = useGenerateMealPlan()
  const qc = useQueryClient()
  const [replan, setReplan] = useState<ReplanState>({ open: false })
  const [recipe, setRecipe] = useState<RecipeState>({ open: false })
  const [pickMeal, setPickMeal] = useState<PickMealState>({ open: false })
  const [generating, setGenerating] = useState(false)
  const [showPlanConfirm, setShowPlanConfirm] = useState(false)

  async function markCooked(day: string, slot: string) {
    await apiClient.patch(`/meals/plan/${weekId}/${day}/${slot}`, { is_cooked: true })
    qc.invalidateQueries({ queryKey: ['mealPlan', weekId] })
  }

  async function skipSlot(day: string, slot: string) {
    await apiClient.patch(`/meals/plan/${weekId}/${day}/${slot}`, { is_skipped: true })
    qc.invalidateQueries({ queryKey: ['mealPlan', weekId] })
  }

  async function changeServings(day: string, slot: string, servings: number) {
    const meal = plan?.days?.[day]?.[slot]
    const originalServings = (meal?.servings as number) || 2
    const patch: Record<string, unknown> = { servings }
    // Scale nutrition proportionally so daily totals stay accurate
    if (meal?.calories && originalServings > 0) {
      patch.calories = Math.round((meal.calories as number) / originalServings * servings)
    }
    if (meal?.protein_g && originalServings > 0) {
      patch.protein_g = Math.round((meal.protein_g as number) / originalServings * servings * 10) / 10
    }
    await apiClient.patch(`/meals/plan/${weekId}/${day}/${slot}`, patch)
    qc.invalidateQueries({ queryKey: ['mealPlan', weekId] })
  }

  function handleToggleScheduleFromSlot(day: string, field: 'home_for_lunch' | 'home_for_dinner') {
    const current = getDaySchedule(day)
    const wasAway = !current[field]
    toggleDaySlot(day, field)
    if (wasAway) {
      // Switched to home — open replan for this slot
      const slot = field === 'home_for_lunch' ? 'lunch' : 'dinner'
      openReplan(day, slot)
    }
  }

  function doGeneratePlan() {
    setGenerating(true)
    generatePlan.mutate(weekId, {
      onSuccess: () => {
        const check = setInterval(() => {
          if (qc.getQueryData(['mealPlan', weekId])) {
            setGenerating(false)
            clearInterval(check)
          }
        }, 5_000)
        setTimeout(() => { setGenerating(false); clearInterval(check) }, 180_000)
      },
      onError: () => setGenerating(false),
    })
  }

  async function rateMeal(day: string, slot: string, rating: number) {
    const meal = plan?.days?.[day]?.[slot]
    if (!meal?.meal_id) return
    await apiClient.post(`/preferences/ratings/${meal.meal_id}`, {
      rating,
      meal_name: meal.meal_name,
    })
  }

  function getDaySchedule(day: string): DaySchedule {
    return weekSchedule?.days?.[day] ?? { home_for_lunch: false, home_for_dinner: true, lunch_guest_count: 0, dinner_guest_count: 0 }
  }

  function toggleDaySlot(day: string, field: 'home_for_lunch' | 'home_for_dinner') {
    const current = getDaySchedule(day)
    updateDaySchedule.mutate({
      weekId,
      day,
      schedule: { ...current, [field]: !current[field] },
    })
  }

  const weekStart = startOfISOWeek(currentDate)
  const dayDates = getDayDates(weekStart)

  const today = new Date()
  const todayName = format(today, 'EEEE').toLowerCase()

  function openReplan(day: string, slot: string) {
    setReplan({ open: true, day, slot, scope: 'single' })
  }

  function openDayReplan(day: string) {
    setReplan({ open: true, day, scope: 'day' })
  }

  function openWeekReplan(scope: 'remainder' | 'full_week') {
    setReplan({ open: true, scope })
  }

  function openRecipe(day: string, slot: string) {
    setRecipe({ open: true, day, slot })
  }

  function openPickMeal(day: string, slot: string) {
    setPickMeal({ open: true, day, slot })
  }

  // Compute daily nutrition totals
  function getDayNutrition(dayName: string) {
    const dayMeals = plan?.days?.[dayName] || {}
    let cal = 0, protein = 0
    for (const slot of SLOTS) {
      const meal = dayMeals[slot]
      if (meal && !meal.is_skipped) {
        cal += meal.calories || 0
        protein += meal.protein_g || 0
      }
    }
    return { cal, protein }
  }

  const calTarget = goals?.daily_calorie_target || 2100
  const proteinMin = goals?.protein_min_g || 127

  return (
    <div className="p-4 pb-24 md:pb-4 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Meal Calendar</h1>
          <p className="text-sm text-gray-500">Week of {format(weekStart, 'MMM d, yyyy')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={prevWeek} className="btn-ghost p-2">
            <ChevronLeft size={18} />
          </button>
          <button onClick={goToToday} className="btn-ghost text-xs px-2 py-1">
            Today
          </button>
          <button onClick={nextWeek} className="btn-ghost p-2">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Generating banner */}
      {generating && (
        <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-4 text-sm text-blue-800">
          <Loader2 size={16} className="animate-spin shrink-0" />
          <span>Generating your plan — this takes ~30–60 seconds. You'll get a Slack message when it's ready, and the calendar will update automatically.</span>
        </div>
      )}

      {/* Week actions */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {!plan && !isLoading && !generating && (
          <button
            onClick={() => setShowPlanConfirm(true)}
            disabled={generating}
            className="btn-primary text-sm flex items-center gap-2"
          >
            <Plus size={14} />
            Generate Plan
          </button>
        )}
        {plan && (
          <>
            <button
              onClick={() => openWeekReplan('remainder')}
              className="btn-secondary text-xs flex items-center gap-1.5"
            >
              <RefreshCw size={12} /> Replan Rest of Week
            </button>
            <button
              onClick={() => openWeekReplan('full_week')}
              className="btn-ghost text-xs"
            >
              Replan Full Week
            </button>
          </>
        )}
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-16" role="status">
          <Loader2 size={24} className="animate-spin text-remy-600" />
          <span className="sr-only">Loading meal plan...</span>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !plan && (
        <div className="text-center py-16 animate-fade-in">
          <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-remy-100 to-remy-50 flex items-center justify-center">
            <span className="text-3xl">🍽️</span>
          </div>
          <h2 className="text-lg font-semibold text-gray-700 mb-2">No meal plan for this week</h2>
          <p className="text-gray-500 text-sm mb-4 max-w-sm mx-auto">
            Let Remy plan your meals for the week based on your preferences and what's in your pantry.
          </p>
        </div>
      )}

      {/* Calendar grid — desktop */}
      {plan && (
        <>
          {/* Desktop: 7-column grid */}
          <div className="hidden md:block">
            <div className="grid grid-cols-7 gap-2 mb-2">
              {DAYS.map((day, i) => {
                const daySched = getDaySchedule(day)
                return (
                  <div key={day} className="text-center">
                    <div className={`text-xs font-semibold uppercase tracking-wide
                      ${day === todayName ? 'text-remy-600' : 'text-gray-500'}`}>
                      {format(dayDates[i], 'EEE')}
                    </div>
                    <div className={`text-sm font-bold mt-0.5
                      ${day === todayName ? 'text-remy-700' : 'text-gray-800'}`}>
                      {format(dayDates[i], 'd')}
                    </div>
                    {/* Schedule toggles */}
                    <div className="flex justify-center gap-1 mt-1">
                      <button
                        onClick={() => toggleDaySlot(day, 'home_for_lunch')}
                        title={daySched.home_for_lunch ? 'Home for lunch' : 'Away for lunch'}
                        className={clsx(
                          'w-5 h-5 rounded flex items-center justify-center transition-colors text-[9px]',
                          daySched.home_for_lunch ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-300'
                        )}
                      >
                        <Coffee size={9} />
                      </button>
                      <button
                        onClick={() => toggleDaySlot(day, 'home_for_dinner')}
                        title={daySched.home_for_dinner ? 'Home for dinner' : 'Away for dinner'}
                        className={clsx(
                          'w-5 h-5 rounded flex items-center justify-center transition-colors',
                          daySched.home_for_dinner ? 'bg-remy-100 text-remy-600' : 'bg-gray-100 text-gray-300'
                        )}
                      >
                        <UtensilsCrossed size={9} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {SLOTS.map((slot) => (
              <div key={slot} className="grid grid-cols-7 gap-2 mb-2">
                {DAYS.map((day) => (
                  <MealSlot
                    key={`${day}-${slot}`}
                    day={day}
                    slot={slot}
                    meal={plan.days?.[day]?.[slot]}
                    weekId={weekId}
                    daySched={getDaySchedule(day)}
                    onReplan={openReplan}
                    onViewRecipe={openRecipe}
                    onMarkCooked={markCooked}
                    onSkip={skipSlot}
                    onRate={rateMeal}
                    onChangeServings={changeServings}
                    onToggleSchedule={handleToggleScheduleFromSlot}
                    onPickMeal={openPickMeal}
                  />
                ))}
              </div>
            ))}

            {/* Daily nutrition row */}
            <div className="grid grid-cols-7 gap-2 mt-3">
              {DAYS.map((day) => {
                const { cal, protein } = getDayNutrition(day)
                return (
                  <div key={day} className="space-y-1">
                    <NutritionBar label="Cal" current={cal} target={calTarget} unit="" color="green" />
                    <NutritionBar label="Prot" current={protein} target={proteinMin} unit="g" color="blue" />
                  </div>
                )
              })}
            </div>
          </div>

          {/* Mobile: stacked day cards */}
          <div className="md:hidden space-y-4">
            {DAYS.map((day, i) => {
              const { cal, protein } = getDayNutrition(day)
              return (
                <div key={day} className={`card ${day === todayName ? 'ring-2 ring-remy-500' : ''}`}>
                  {/* Day header */}
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className={`text-sm font-bold ${day === todayName ? 'text-remy-700' : 'text-gray-800'}`}>
                        {format(dayDates[i], 'EEEE')}
                      </span>
                      <span className="text-xs text-gray-400">{format(dayDates[i], 'MMM d')}</span>
                      {/* Schedule toggles */}
                      {(() => {
                        const ds = getDaySchedule(day)
                        return (
                          <div className="flex gap-1">
                            <button
                              onClick={() => toggleDaySlot(day, 'home_for_lunch')}
                              title={ds.home_for_lunch ? 'Home for lunch' : 'Away for lunch'}
                              className={clsx('w-5 h-5 rounded flex items-center justify-center transition-colors',
                                ds.home_for_lunch ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-300')}
                            ><Coffee size={9} /></button>
                            <button
                              onClick={() => toggleDaySlot(day, 'home_for_dinner')}
                              title={ds.home_for_dinner ? 'Home for dinner' : 'Away for dinner'}
                              className={clsx('w-5 h-5 rounded flex items-center justify-center transition-colors',
                                ds.home_for_dinner ? 'bg-remy-100 text-remy-600' : 'bg-gray-100 text-gray-300')}
                            ><UtensilsCrossed size={9} /></button>
                          </div>
                        )
                      })()}
                    </div>
                    <button
                      onClick={() => openDayReplan(day)}
                      className="btn-ghost text-xs flex items-center gap-1"
                    >
                      <RefreshCw size={11} /> Replan
                    </button>
                  </div>

                  {/* Meal slots */}
                  <div className="space-y-2 mb-3">
                    {SLOTS.map((slot) => (
                      <div key={slot} className="flex items-center gap-2">
                        <span className="text-xs text-gray-400 w-14 capitalize">{slot}</span>
                        <div className="flex-1">
                          <MealSlot
                            day={day}
                            slot={slot}
                            meal={plan.days?.[day]?.[slot]}
                            weekId={weekId}
                            daySched={getDaySchedule(day)}
                            onReplan={openReplan}
                            onViewRecipe={openRecipe}
                            onMarkCooked={markCooked}
                            onSkip={skipSlot}
                            onRate={rateMeal}
                            onChangeServings={changeServings}
                            onToggleSchedule={handleToggleScheduleFromSlot}
                            onPickMeal={openPickMeal}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Day nutrition */}
                  <div className="space-y-1.5 pt-2 border-t border-gray-100">
                    <NutritionBar label="Calories" current={cal} target={calTarget} unit="" color="green" />
                    <NutritionBar label="Protein" current={protein} target={proteinMin} unit="g" color="blue" />
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      {/* Pre-plan schedule confirmation modal */}
      {showPlanConfirm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Confirm weekly schedule">
          <div className="modal-backdrop" onClick={() => setShowPlanConfirm(false)} />
          <div className="modal-panel w-full sm:w-[440px] p-6">
            <div className="flex items-center gap-2 mb-1">
              <CalendarCheck size={18} className="text-remy-600" />
              <h2 className="font-semibold text-gray-900">Confirm Weekly Schedule</h2>
            </div>
            <p className="text-sm text-gray-500 mb-4">
              Toggle which meals you'll be home for. The AI will only plan meals you're home for.
            </p>
            <div className="space-y-1">
              <div className="grid grid-cols-3 gap-2 mb-2 px-1">
                <span className="text-xs text-gray-400 font-medium">Day</span>
                <span className="text-xs text-gray-400 font-medium text-center">Lunch</span>
                <span className="text-xs text-gray-400 font-medium text-center">Dinner</span>
              </div>
              {DAYS.map((day, i) => {
                const ds = getDaySchedule(day)
                return (
                  <div key={day} className="grid grid-cols-3 gap-2 items-center py-1">
                    <span className={`text-sm font-medium ${day === todayName ? 'text-remy-700' : 'text-gray-700'}`}>
                      {format(dayDates[i], 'EEE MMM d')}
                    </span>
                    <div className="flex justify-center">
                      <button
                        onClick={() => toggleDaySlot(day, 'home_for_lunch')}
                        title={ds.home_for_lunch ? 'Home for lunch' : 'Away for lunch'}
                        className={clsx(
                          'w-9 h-9 rounded-lg flex items-center justify-center transition-colors',
                          ds.home_for_lunch ? 'bg-blue-100 text-blue-600' : 'bg-gray-100 text-gray-300'
                        )}
                      >
                        <Coffee size={15} />
                      </button>
                    </div>
                    <div className="flex justify-center">
                      <button
                        onClick={() => toggleDaySlot(day, 'home_for_dinner')}
                        title={ds.home_for_dinner ? 'Home for dinner' : 'Away for dinner'}
                        className={clsx(
                          'w-9 h-9 rounded-lg flex items-center justify-center transition-colors',
                          ds.home_for_dinner ? 'bg-remy-100 text-remy-600' : 'bg-gray-100 text-gray-300'
                        )}
                      >
                        <UtensilsCrossed size={15} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setShowPlanConfirm(false)} className="btn-secondary flex-1">Cancel</button>
              <button
                onClick={() => { setShowPlanConfirm(false); doGeneratePlan() }}
                className="btn-primary flex-1 flex items-center justify-center gap-2"
              >
                <Plus size={14} /> Generate Plan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Replan modal */}
      {replan.open && (
        <ReplanModal
          weekId={weekId}
          day={replan.day}
          slot={replan.slot}
          scope={replan.scope}
          onClose={() => setReplan({ open: false })}
        />
      )}

      {/* Recipe modal */}
      {recipe.open && recipe.day && recipe.slot && (
        <RecipeCard
          weekId={weekId}
          day={recipe.day}
          slot={recipe.slot}
          onClose={() => setRecipe({ open: false })}
        />
      )}

      {/* Pick meal modal */}
      {pickMeal.open && pickMeal.day && pickMeal.slot && (
        <PickMealModal
          weekId={weekId}
          day={pickMeal.day}
          slot={pickMeal.slot as 'breakfast' | 'lunch' | 'dinner'}
          onClose={() => setPickMeal({ open: false })}
          onPicked={() => {
            qc.invalidateQueries({ queryKey: ['mealPlan', weekId] })
            setPickMeal({ open: false })
          }}
        />
      )}
    </div>
  )
}

// ── Pick Meal Modal ─────────────────────────────────────────────────────────

interface PickMealModalProps {
  weekId: string
  day: string
  slot: 'breakfast' | 'lunch' | 'dinner'
  onClose: () => void
  onPicked: () => void
}

function PickMealModal({ weekId, day, slot, onClose, onPicked }: PickMealModalProps) {
  const [search, setSearch] = useState('')
  const [filterType, setFilterType] = useState(slot === 'breakfast' ? 'breakfast' : '')
  const [saving, setSaving] = useState(false)

  const { data: mealsData, isLoading } = useQuery({
    queryKey: ['meals-library'],
    queryFn: async () => (await apiClient.get('/meals/')).data.meals as {
      meal_id: string; name: string; meal_type: string; source: string;
      calories_per_serving?: number; protein_g?: number; prep_time_minutes?: number;
      servings: number; cuisine?: string; ingredients: {name: string}[]
    }[],
  })

  const filtered = (mealsData || []).filter(m => {
    const matchSearch = !search || m.name.toLowerCase().includes(search.toLowerCase())
    const matchType = !filterType || m.meal_type === filterType
    return matchSearch && matchType
  })

  async function pickMeal(meal: typeof filtered[0]) {
    setSaving(true)
    try {
      await apiClient.patch(`/meals/plan/${weekId}/${day}/${slot}`, {
        meal_id: meal.meal_id,
        meal_name: meal.name,
        source: meal.source,
        calories: meal.calories_per_serving,
        protein_g: meal.protein_g,
        prep_time_minutes: meal.prep_time_minutes,
        servings: meal.servings,
        is_cooked: false,
        is_skipped: false,
      })
      onPicked()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label="Pick a meal">
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal-panel w-full sm:w-[480px] flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <h2 className="font-semibold text-gray-900">Add Meal</h2>
            <p className="text-xs text-gray-400 mt-0.5 capitalize">{day} · {slot}</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5"><X size={16} /></button>
        </div>

        {/* Search + filter */}
        <div className="flex gap-2 px-4 pt-3 pb-2">
          <div className="relative flex-1">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              className="input pl-8 text-sm"
              placeholder="Search meals..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              autoFocus
            />
          </div>
          <select
            className="input text-sm w-28"
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
          >
            <option value="">All types</option>
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
          </select>
        </div>

        {/* Meals list */}
        <div className="overflow-y-auto flex-1 px-4 pb-4">
          {isLoading && (
            <div className="flex justify-center py-8">
              <Loader2 size={20} className="animate-spin text-remy-600" />
            </div>
          )}
          {!isLoading && filtered.length === 0 && (
            <div className="text-center py-10">
              <ChefHat size={28} className="mx-auto text-gray-300 mb-2" />
              <p className="text-sm text-gray-500">No meals found</p>
            </div>
          )}
          <div className="space-y-1.5 mt-1">
            {filtered.map(meal => (
              <button
                key={meal.meal_id}
                onClick={() => pickMeal(meal)}
                disabled={saving}
                className="w-full text-left px-3 py-2.5 rounded-lg border border-gray-200 hover:border-remy-300 hover:bg-remy-50 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{meal.name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      {meal.cuisine && (
                        <span className="text-xs text-gray-400">{meal.cuisine}</span>
                      )}
                      {meal.prep_time_minutes && (
                        <span className="text-xs text-gray-400">{meal.prep_time_minutes} min</span>
                      )}
                      {meal.calories_per_serving && (
                        <span className="text-xs text-gray-400">{meal.calories_per_serving} cal</span>
                      )}
                    </div>
                  </div>
                  <span className="text-xs text-gray-400 capitalize flex-shrink-0">{meal.meal_type}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
