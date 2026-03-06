import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../api/client'
import { Plus, Pencil, Trash2, X, Save, Loader2, ChefHat, Clock, Users, Flame, Package } from 'lucide-react'

// ── Types ──────────────────────────────────────────────────────────────────

interface Meal {
  meal_id: string
  name: string
  meal_type: string
  source: string
  cuisine?: string
  prep_time_minutes?: number
  calories_per_serving?: number
  protein_g?: number
  carbs_g?: number
  fat_g?: number
  servings: number
  ingredients: { name: string; amount?: number; unit?: string }[]
  dish_ids?: string[]
  recipe_steps: string[]
  recipe_tips?: string
  notes?: string
}

interface DishSummary {
  dish_id: string
  name: string
  cuisine?: string
  calories_per_serving?: number
  protein_g?: number
}

const EMPTY_MEAL: Omit<Meal, 'meal_id'> = {
  name: '',
  meal_type: 'dinner',
  source: 'home_cooked',
  cuisine: '',
  prep_time_minutes: 30,
  calories_per_serving: undefined,
  protein_g: undefined,
  carbs_g: undefined,
  fat_g: undefined,
  servings: 2,
  ingredients: [],
  dish_ids: [],
  recipe_steps: [],
  recipe_tips: '',
  notes: '',
}

const CUISINES = [
  'American', 'Italian', 'Mexican', 'Asian', 'Mediterranean',
  'Middle Eastern', 'Indian', 'Greek', 'Thai', 'Japanese', 'Other',
]

// ── Hooks ──────────────────────────────────────────────────────────────────

function useMealsList() {
  return useQuery({
    queryKey: ['meals-library'],
    queryFn: async () => {
      const res = await apiClient.get('/meals/')
      return res.data.meals as Meal[]
    },
  })
}

function useDishList() {
  return useQuery({
    queryKey: ['dishes-for-meals'],
    queryFn: async () => {
      const res = await apiClient.get('/dishes/')
      return res.data.dishes as DishSummary[]
    },
    staleTime: 60_000,
  })
}

function useInventoryNames() {
  return useQuery({
    queryKey: ['inventory-names'],
    queryFn: async () => {
      const res = await apiClient.get('/inventory/')
      return (res.data.items as { name: string }[]).map(i => i.name.toLowerCase())
    },
    staleTime: 60_000,
  })
}

function countIngredientsOnHand(
  ingredients: { name: string }[],
  invNames: string[],
): number {
  return ingredients.filter(ing => {
    const ingLower = ing.name.toLowerCase()
    return invNames.some(inv => ingLower.includes(inv) || inv.includes(ingLower))
  }).length
}

function useCreateMeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: Omit<Meal, 'meal_id'>) => {
      const res = await apiClient.post('/meals/', data)
      return res.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['meals-library'] }),
  })
}

function useUpdateMeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Omit<Meal, 'meal_id'> }) => {
      const res = await apiClient.put(`/meals/${id}`, data)
      return res.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['meals-library'] }),
  })
}

function useDeleteMeal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await apiClient.delete(`/meals/${id}`)
      return res.data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['meals-library'] }),
  })
}

// ── Meal Form Modal ─────────────────────────────────────────────────────────

function MealFormModal({
  initial,
  onSave,
  onClose,
  isSaving,
}: {
  initial: Omit<Meal, 'meal_id'>
  onSave: (data: Omit<Meal, 'meal_id'>) => void
  onClose: () => void
  isSaving: boolean
}) {
  const [form, setForm] = useState<Omit<Meal, 'meal_id'>>(initial)
  const [ingredientInput, setIngredientInput] = useState('')
  const [stepInput, setStepInput] = useState('')
  const { data: allDishes = [] } = useDishList()

  function set<K extends keyof typeof form>(key: K, val: (typeof form)[K]) {
    setForm(f => ({ ...f, [key]: val }))
  }

  function addIngredient() {
    const trimmed = ingredientInput.trim()
    if (!trimmed) return
    set('ingredients', [...form.ingredients, { name: trimmed }])
    setIngredientInput('')
  }

  function removeIngredient(i: number) {
    set('ingredients', form.ingredients.filter((_, idx) => idx !== i))
  }

  function addStep() {
    const trimmed = stepInput.trim()
    if (!trimmed) return
    set('recipe_steps', [...form.recipe_steps, trimmed])
    setStepInput('')
  }

  function removeStep(i: number) {
    set('recipe_steps', form.recipe_steps.filter((_, idx) => idx !== i))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto py-4 px-4 animate-fade-in" role="dialog" aria-modal="true" aria-label={form.name ? `Edit ${form.name}` : 'Add new meal'}>
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl my-auto animate-scale-in">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-900">
            {form.name ? `Edit: ${form.name}` : 'Add New Meal'}
          </h2>
          <button onClick={onClose} className="btn-ghost p-1.5">
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Name + Type */}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-gray-600 mb-1">Meal Name *</label>
              <input
                className="input"
                placeholder="e.g., Lemon Herb Chicken Thighs"
                value={form.name}
                onChange={e => set('name', e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Type</label>
              <select className="input" value={form.meal_type} onChange={e => set('meal_type', e.target.value)}>
                <option value="dinner">Dinner</option>
                <option value="lunch">Lunch</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Cuisine</label>
              <select className="input" value={form.cuisine || ''} onChange={e => set('cuisine', e.target.value)}>
                <option value="">— Select —</option>
                {CUISINES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          {/* Prep + Servings */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Prep Time (min)</label>
              <input
                type="number"
                className="input"
                value={form.prep_time_minutes ?? ''}
                onChange={e => set('prep_time_minutes', parseInt(e.target.value) || undefined)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Servings</label>
              <input
                type="number"
                className="input"
                min={1}
                max={12}
                value={form.servings}
                onChange={e => set('servings', parseInt(e.target.value) || 2)}
              />
            </div>
            <div>
              {/* spacer */}
            </div>
          </div>

          {/* Nutrition */}
          <div>
            <p className="text-xs font-medium text-gray-600 mb-2">Nutrition (per serving — optional)</p>
            <div className="grid grid-cols-4 gap-3">
              {[
                { key: 'calories_per_serving' as const, label: 'Calories' },
                { key: 'protein_g' as const, label: 'Protein (g)' },
                { key: 'carbs_g' as const, label: 'Carbs (g)' },
                { key: 'fat_g' as const, label: 'Fat (g)' },
              ].map(({ key, label }) => (
                <div key={key}>
                  <label className="block text-xs text-gray-500 mb-1">{label}</label>
                  <input
                    type="number"
                    className="input text-sm"
                    value={form[key] ?? ''}
                    onChange={e => set(key, parseFloat(e.target.value) || undefined)}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Ingredients */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-2">Ingredients</label>
            <div className="flex gap-2 mb-2">
              <input
                className="input flex-1 text-sm"
                placeholder="e.g., 1.5 lbs chicken thighs"
                value={ingredientInput}
                onChange={e => setIngredientInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addIngredient()}
              />
              <button onClick={addIngredient} className="btn-secondary text-sm px-3">Add</button>
            </div>
            {form.ingredients.length > 0 && (
              <ul className="space-y-1">
                {form.ingredients.map((ing, i) => (
                  <li key={i} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-1.5 text-sm">
                    <span>{ing.name}</span>
                    <button onClick={() => removeIngredient(i)} className="text-gray-400 hover:text-red-500 ml-2">
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Dishes */}
          {allDishes.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-2">Component Dishes (optional)</label>
              <p className="text-xs text-gray-400 mb-2">Select dishes that make up this meal (e.g. rice + sauce + protein).</p>
              <div className="space-y-1 max-h-40 overflow-y-auto pr-1">
                {allDishes.map(dish => {
                  const selected = (form.dish_ids || []).includes(dish.dish_id)
                  return (
                    <label key={dish.dish_id} className="flex items-center gap-2 cursor-pointer py-1 px-2 rounded-lg hover:bg-gray-50">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => {
                          const current = form.dish_ids || []
                          set('dish_ids', selected
                            ? current.filter(id => id !== dish.dish_id)
                            : [...current, dish.dish_id]
                          )
                        }}
                      />
                      <span className="text-sm text-gray-800">{dish.name}</span>
                      {dish.cuisine && <span className="text-xs text-gray-400">{dish.cuisine}</span>}
                      {dish.calories_per_serving && (
                        <span className="text-xs text-gray-400 ml-auto">{dish.calories_per_serving} cal</span>
                      )}
                    </label>
                  )
                })}
              </div>
            </div>
          )}

          {/* Steps */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-2">Recipe Steps</label>
            <div className="flex gap-2 mb-2">
              <input
                className="input flex-1 text-sm"
                placeholder="e.g., Season chicken with salt, pepper, and herbs"
                value={stepInput}
                onChange={e => setStepInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addStep()}
              />
              <button onClick={addStep} className="btn-secondary text-sm px-3">Add</button>
            </div>
            {form.recipe_steps.length > 0 && (
              <ol className="space-y-1">
                {form.recipe_steps.map((step, i) => (
                  <li key={i} className="flex items-start gap-2 bg-gray-50 rounded-lg px-3 py-1.5 text-sm">
                    <span className="text-xs font-bold text-remy-600 mt-0.5 w-4 flex-shrink-0">{i + 1}.</span>
                    <span className="flex-1">{step}</span>
                    <button onClick={() => removeStep(i)} className="text-gray-400 hover:text-red-500 ml-1 flex-shrink-0">
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Tips / Notes</label>
            <textarea
              className="input text-sm resize-none"
              rows={2}
              placeholder="Any tips or notes for Claude when planning this meal..."
              value={form.recipe_tips || ''}
              onChange={e => set('recipe_tips', e.target.value)}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-100">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button
            onClick={() => onSave(form)}
            disabled={!form.name.trim() || isSaving}
            className="btn-primary flex items-center gap-2"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Save Meal
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Meal Card ──────────────────────────────────────────────────────────────

function MealCard({
  meal,
  onEdit,
  onDelete,
  invNames,
  allDishes,
}: {
  meal: Meal
  onEdit: () => void
  onDelete: () => void
  invNames: string[]
  allDishes: DishSummary[]
}) {
  const cuisineColor: Record<string, string> = {
    Italian: 'bg-red-50 text-red-700',
    Mexican: 'bg-orange-50 text-orange-700',
    Asian: 'bg-yellow-50 text-yellow-700',
    Mediterranean: 'bg-blue-50 text-blue-700',
    American: 'bg-gray-100 text-gray-700',
    Indian: 'bg-amber-50 text-amber-700',
    Thai: 'bg-lime-50 text-lime-700',
    Greek: 'bg-sky-50 text-sky-700',
    Japanese: 'bg-pink-50 text-pink-700',
    'Middle Eastern': 'bg-purple-50 text-purple-700',
  }
  const cColor = cuisineColor[meal.cuisine || ''] || 'bg-gray-100 text-gray-600'

  return (
    <div className="card group flex flex-col gap-2 cursor-default">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-gray-900 truncate leading-tight">{meal.name}</h3>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            {meal.cuisine && (
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cColor}`}>
                {meal.cuisine}
              </span>
            )}
            <span className="text-xs text-gray-400 capitalize">{meal.meal_type}</span>
          </div>
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
          <button onClick={onEdit} className="btn-ghost p-1.5 text-gray-500">
            <Pencil size={14} />
          </button>
          <button onClick={onDelete} className="btn-ghost p-1.5 text-red-400 hover:text-red-600">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs text-gray-500">
        {meal.prep_time_minutes && (
          <span className="flex items-center gap-1">
            <Clock size={12} /> {meal.prep_time_minutes} min
          </span>
        )}
        {meal.servings && (
          <span className="flex items-center gap-1">
            <Users size={12} /> {meal.servings} servings
          </span>
        )}
        {meal.calories_per_serving && (
          <span className="flex items-center gap-1">
            <Flame size={12} /> {meal.calories_per_serving} cal
          </span>
        )}
        {meal.protein_g && (
          <span className="font-medium text-remy-600">{meal.protein_g}g protein</span>
        )}
      </div>

      {meal.ingredients.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-gray-400 truncate flex-1">
            {meal.ingredients.slice(0, 3).map(i => i.name).join(', ')}
            {meal.ingredients.length > 3 ? ` +${meal.ingredients.length - 3} more` : ''}
          </p>
          {invNames.length > 0 && (
            <span className="flex items-center gap-1 text-xs shrink-0" title="Ingredients on hand">
              <Package size={11} className={
                countIngredientsOnHand(meal.ingredients, invNames) === meal.ingredients.length
                  ? 'text-green-500'
                  : 'text-gray-400'
              } />
              <span className={
                countIngredientsOnHand(meal.ingredients, invNames) === meal.ingredients.length
                  ? 'text-green-600 font-medium'
                  : 'text-gray-400'
              }>
                {countIngredientsOnHand(meal.ingredients, invNames)}/{meal.ingredients.length}
              </span>
            </span>
          )}
        </div>
      )}
      {(meal.dish_ids?.length ?? 0) > 0 && (
        <div className="flex items-center gap-1 flex-wrap">
          <ChefHat size={11} className="text-remy-400" />
          {(meal.dish_ids || []).map(id => {
            const dish = allDishes.find(d => d.dish_id === id)
            return dish ? (
              <span key={id} className="text-xs bg-remy-50 text-remy-700 rounded px-1.5 py-0.5">{dish.name}</span>
            ) : null
          })}
        </div>
      )}
    </div>
  )
}

// ── Main Page ──────────────────────────────────────────────────────────────

export default function Meals() {
  const { data: meals, isLoading } = useMealsList()
  const { data: invNames = [] } = useInventoryNames()
  const { data: allDishes = [] } = useDishList()
  const createMeal = useCreateMeal()
  const updateMeal = useUpdateMeal()
  const deleteMeal = useDeleteMeal()

  const [showForm, setShowForm] = useState(false)
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)
  const [filterCuisine, setFilterCuisine] = useState('')
  const [filterType, setFilterType] = useState('')
  const [filterMaxPrep, setFilterMaxPrep] = useState(0)
  const [search, setSearch] = useState('')

  async function handleSave(data: Omit<Meal, 'meal_id'>) {
    if (editingMeal) {
      await updateMeal.mutateAsync({ id: editingMeal.meal_id, data })
    } else {
      await createMeal.mutateAsync(data)
    }
    setShowForm(false)
    setEditingMeal(null)
  }

  function openEdit(meal: Meal) {
    setEditingMeal(meal)
    setShowForm(true)
  }

  function openAdd() {
    setEditingMeal(null)
    setShowForm(true)
  }

  async function confirmDelete(id: string) {
    await deleteMeal.mutateAsync(id)
    setDeleteConfirm(null)
  }

  const filtered = (meals || []).filter(m => {
    const matchesCuisine = !filterCuisine || m.cuisine === filterCuisine
    const matchesSearch = !search || m.name.toLowerCase().includes(search.toLowerCase())
    const matchesType = !filterType || m.meal_type === filterType
    const matchesPrep = !filterMaxPrep || !m.prep_time_minutes || m.prep_time_minutes <= filterMaxPrep
    return matchesCuisine && matchesSearch && matchesType && matchesPrep
  })

  const cuisinesInUse = [...new Set((meals || []).map(m => m.cuisine).filter(Boolean))] as string[]

  return (
    <div className="p-4 max-w-4xl mx-auto pb-24 md:pb-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Meal Library</h1>
          <p className="text-sm text-gray-500">Home-cooked meals Claude can plan for you</p>
        </div>
        <button onClick={openAdd} className="btn-primary flex items-center gap-2 text-sm">
          <Plus size={16} /> Add Meal
        </button>
      </div>

      {/* Filters */}
      {(meals || []).length > 0 && (
        <div className="flex gap-2 mb-4 flex-wrap">
          <input
            className="input flex-1 min-w-48 text-sm"
            placeholder="Search meals..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <select
            className="input text-sm w-32"
            value={filterType}
            onChange={e => setFilterType(e.target.value)}
          >
            <option value="">All types</option>
            <option value="lunch">Lunch</option>
            <option value="dinner">Dinner</option>
          </select>
          <select
            className="input text-sm w-36"
            value={filterMaxPrep}
            onChange={e => setFilterMaxPrep(Number(e.target.value))}
          >
            <option value={0}>Any prep time</option>
            <option value={20}>≤ 20 min</option>
            <option value={30}>≤ 30 min</option>
            <option value={45}>≤ 45 min</option>
            <option value={60}>≤ 60 min</option>
          </select>
          <select
            className="input text-sm w-36"
            value={filterCuisine}
            onChange={e => setFilterCuisine(e.target.value)}
          >
            <option value="">All cuisines</option>
            {cuisinesInUse.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-16" role="status">
          <Loader2 size={24} className="animate-spin text-remy-600" />
          <span className="sr-only">Loading meals...</span>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && (meals || []).length === 0 && (
        <div className="text-center py-16 animate-fade-in">
          <div className="w-20 h-20 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-blue-100 to-blue-50 flex items-center justify-center">
            <ChefHat size={36} className="text-blue-400" />
          </div>
          <h2 className="text-lg font-semibold text-gray-700 mb-2">No meals yet</h2>
          <p className="text-gray-500 text-sm mb-5 max-w-xs mx-auto">
            Add your favourite home-cooked dinners so Remy knows what to plan for you each week.
          </p>
          <button onClick={openAdd} className="btn-primary flex items-center gap-2 mx-auto text-sm">
            <Plus size={16} /> Add Your First Meal
          </button>
        </div>
      )}

      {/* Grid */}
      {filtered.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map(meal => (
            <MealCard
              key={meal.meal_id}
              meal={meal}
              invNames={invNames}
              allDishes={allDishes}
              onEdit={() => openEdit(meal)}
              onDelete={() => setDeleteConfirm(meal.meal_id)}
            />
          ))}
        </div>
      )}

      {/* No results from filter */}
      {!isLoading && (meals || []).length > 0 && filtered.length === 0 && (
        <p className="text-center text-gray-500 text-sm py-8">No meals match your filter.</p>
      )}

      {/* Add / Edit modal */}
      {showForm && (
        <MealFormModal
          initial={editingMeal
            ? { ...editingMeal }
            : { ...EMPTY_MEAL }
          }
          onSave={handleSave}
          onClose={() => { setShowForm(false); setEditingMeal(null) }}
          isSaving={createMeal.isPending || updateMeal.isPending}
        />
      )}

      {/* Delete confirmation */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4" role="dialog" aria-modal="true" aria-label="Confirm deletion">
          <div className="modal-backdrop" onClick={() => setDeleteConfirm(null)} />
          <div className="relative bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full animate-scale-in">
            <h3 className="font-semibold text-gray-900 mb-2">Delete this meal?</h3>
            <p className="text-sm text-gray-500 mb-5">
              This meal will be removed from your library. Past meal plan entries won't be affected.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirm(null)} className="btn-secondary flex-1">Cancel</button>
              <button
                onClick={() => confirmDelete(deleteConfirm)}
                disabled={deleteMeal.isPending}
                className="btn-primary flex-1 flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700"
              >
                {deleteMeal.isPending ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
