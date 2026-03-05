import { useState } from 'react'
import { Plus, Loader2, ChefHat, Trash2, Pencil, X, Check, ChevronDown, ChevronUp, Flame, Beef } from 'lucide-react'
import { useDishes, useCreateDish, useUpdateDish, useDeleteDish, type Dish, type DishIngredient } from '../api/dishes'

const CUISINES = ['Italian', 'Asian', 'Mexican', 'Mediterranean', 'American', 'Middle Eastern', 'Indian', 'Other']

const EMPTY_FORM = {
  name: '',
  description: '',
  cuisine: '',
  servings: 2,
  prep_time_minutes: '',
  instructions: [''],
  notes: '',
  calories_per_serving: '',
  protein_g: '',
  carbs_g: '',
  fat_g: '',
}

type FormState = typeof EMPTY_FORM

function IngredientEditor({
  ingredients,
  onChange,
}: {
  ingredients: DishIngredient[]
  onChange: (ingredients: DishIngredient[]) => void
}) {
  function update(idx: number, field: keyof DishIngredient, value: string | number | boolean) {
    const next = ingredients.map((ing, i) =>
      i === idx ? { ...ing, [field]: value } : ing
    )
    onChange(next)
  }

  function add() {
    onChange([...ingredients, { name: '', quantity: 1, unit: '', is_pantry_staple: false }])
  }

  function remove(idx: number) {
    onChange(ingredients.filter((_, i) => i !== idx))
  }

  return (
    <div className="space-y-2">
      {ingredients.map((ing, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <input
            className="input flex-1 text-sm"
            placeholder="Ingredient name"
            value={ing.name}
            onChange={(e) => update(idx, 'name', e.target.value)}
          />
          <input
            type="number"
            step="0.25"
            className="input w-16 text-sm"
            placeholder="Qty"
            value={ing.quantity}
            onChange={(e) => update(idx, 'quantity', parseFloat(e.target.value) || 0)}
          />
          <input
            className="input w-16 text-sm"
            placeholder="Unit"
            value={ing.unit}
            onChange={(e) => update(idx, 'unit', e.target.value)}
          />
          <label className="flex items-center gap-1 text-xs text-gray-500 flex-shrink-0">
            <input
              type="checkbox"
              checked={ing.is_pantry_staple ?? false}
              onChange={(e) => update(idx, 'is_pantry_staple', e.target.checked)}
            />
            Pantry
          </label>
          <button
            onClick={() => remove(idx)}
            className="w-6 h-6 rounded-md bg-gray-100 hover:bg-red-100 text-gray-400 hover:text-red-500 flex items-center justify-center flex-shrink-0"
          >
            <X size={11} />
          </button>
        </div>
      ))}
      <button
        onClick={add}
        className="text-xs text-remy-600 hover:text-remy-800 flex items-center gap-1"
      >
        <Plus size={12} /> Add ingredient
      </button>
    </div>
  )
}

function DishForm({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial?: Partial<Dish>
  onSave: (data: Omit<Dish, 'dish_id'>) => void
  onCancel: () => void
  saving: boolean
}) {
  const [form, setForm] = useState<FormState>({
    ...EMPTY_FORM,
    ...(initial
      ? {
          name: initial.name || '',
          description: initial.description || '',
          cuisine: initial.cuisine || '',
          servings: initial.servings ?? 2,
          prep_time_minutes: initial.prep_time_minutes?.toString() || '',
          instructions: initial.instructions?.length ? initial.instructions : [''],
          notes: initial.notes || '',
          calories_per_serving: initial.calories_per_serving?.toString() || '',
          protein_g: initial.protein_g?.toString() || '',
          carbs_g: initial.carbs_g?.toString() || '',
          fat_g: initial.fat_g?.toString() || '',
        }
      : {}),
  })
  const [ingredients, setIngredients] = useState<DishIngredient[]>(
    initial?.ingredients?.length ? initial.ingredients : [{ name: '', quantity: 1, unit: '' }]
  )

  function setInstruction(idx: number, val: string) {
    const next = form.instructions.map((s, i) => (i === idx ? val : s))
    setForm(f => ({ ...f, instructions: next }))
  }

  function addInstruction() {
    setForm(f => ({ ...f, instructions: [...f.instructions, ''] }))
  }

  function removeInstruction(idx: number) {
    setForm(f => ({ ...f, instructions: f.instructions.filter((_, i) => i !== idx) }))
  }

  function handleSave() {
    onSave({
      name: form.name,
      description: form.description || undefined,
      cuisine: form.cuisine || undefined,
      servings: Number(form.servings) || 2,
      prep_time_minutes: form.prep_time_minutes ? Number(form.prep_time_minutes) : undefined,
      ingredients: ingredients.filter(i => i.name.trim()),
      instructions: form.instructions.filter(s => s.trim()),
      notes: form.notes || undefined,
      calories_per_serving: form.calories_per_serving ? Number(form.calories_per_serving) : undefined,
      protein_g: form.protein_g ? Number(form.protein_g) : undefined,
      carbs_g: form.carbs_g ? Number(form.carbs_g) : undefined,
      fat_g: form.fat_g ? Number(form.fat_g) : undefined,
    })
  }

  return (
    <div className="space-y-4">
      {/* Name + cuisine */}
      <div className="flex gap-2">
        <input
          className="input flex-1"
          placeholder="Dish name *"
          value={form.name}
          onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
          autoFocus
        />
        <select
          className="input w-36"
          value={form.cuisine}
          onChange={(e) => setForm(f => ({ ...f, cuisine: e.target.value }))}
        >
          <option value="">Cuisine</option>
          {CUISINES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {/* Description */}
      <input
        className="input"
        placeholder="Short description (optional)"
        value={form.description}
        onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
      />

      {/* Servings + prep time */}
      <div className="flex gap-2">
        <div className="flex-1">
          <label className="block text-xs text-gray-500 mb-1">Servings</label>
          <input
            type="number"
            min="1"
            className="input"
            value={form.servings}
            onChange={(e) => setForm(f => ({ ...f, servings: Number(e.target.value) }))}
          />
        </div>
        <div className="flex-1">
          <label className="block text-xs text-gray-500 mb-1">Prep time (min)</label>
          <input
            type="number"
            className="input"
            placeholder="—"
            value={form.prep_time_minutes}
            onChange={(e) => setForm(f => ({ ...f, prep_time_minutes: e.target.value }))}
          />
        </div>
      </div>

      {/* Ingredients */}
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-2">Ingredients</label>
        <IngredientEditor ingredients={ingredients} onChange={setIngredients} />
      </div>

      {/* Instructions */}
      <div>
        <label className="block text-xs font-medium text-gray-500 mb-2">Instructions (optional)</label>
        <div className="space-y-1.5">
          {form.instructions.map((step, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="text-xs text-gray-400 w-5 text-right flex-shrink-0">{idx + 1}.</span>
              <input
                className="input flex-1 text-sm"
                placeholder={`Step ${idx + 1}`}
                value={step}
                onChange={(e) => setInstruction(idx, e.target.value)}
              />
              <button
                onClick={() => removeInstruction(idx)}
                className="w-6 h-6 rounded-md bg-gray-100 hover:bg-red-100 text-gray-400 hover:text-red-500 flex items-center justify-center flex-shrink-0"
              >
                <X size={11} />
              </button>
            </div>
          ))}
          <button
            onClick={addInstruction}
            className="text-xs text-remy-600 hover:text-remy-800 flex items-center gap-1"
          >
            <Plus size={12} /> Add step
          </button>
        </div>
      </div>

      {/* Nutrition override */}
      <div className="border-t border-gray-100 pt-3">
        <p className="text-xs font-medium text-gray-500 mb-2">Nutrition per serving (optional — auto-calculated from inventory)</p>
        <div className="grid grid-cols-4 gap-2">
          {[
            { key: 'calories_per_serving', label: 'Cal' },
            { key: 'protein_g', label: 'Protein' },
            { key: 'carbs_g', label: 'Carbs' },
            { key: 'fat_g', label: 'Fat' },
          ].map(({ key, label }) => (
            <div key={key}>
              <label className="block text-[10px] text-gray-400 mb-1">{label}</label>
              <input
                type="number"
                step="0.1"
                className="input text-sm"
                placeholder="—"
                value={(form as unknown as Record<string, string>)[key]}
                onChange={(e) => setForm(f => ({ ...f, [key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <button onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
        <button
          onClick={handleSave}
          disabled={!form.name.trim() || saving}
          className="btn-primary flex-1 flex items-center justify-center gap-2"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          Save Dish
        </button>
      </div>
    </div>
  )
}

function DishCard({
  dish,
  onEdit,
  onDelete,
}: {
  dish: Dish
  onEdit: () => void
  onDelete: () => void
}) {
  const [expanded, setExpanded] = useState(false)

  const calories = dish.calories_per_serving ?? dish.calculated_calories
  const protein = dish.protein_g ?? dish.calculated_protein_g

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
      <div className="p-3 flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-gray-900 text-sm">{dish.name}</span>
            {dish.cuisine && (
              <span className="text-xs bg-gray-100 text-gray-500 rounded px-1.5 py-0.5">{dish.cuisine}</span>
            )}
            {dish.prep_time_minutes && (
              <span className="text-xs text-gray-400">{dish.prep_time_minutes}m</span>
            )}
          </div>
          {dish.description && (
            <p className="text-xs text-gray-500 mt-0.5 truncate">{dish.description}</p>
          )}
          <div className="flex items-center gap-3 mt-1.5">
            {calories != null && (
              <span className="flex items-center gap-1 text-xs text-orange-600">
                <Flame size={10} /> {Math.round(calories)} cal
              </span>
            )}
            {protein != null && (
              <span className="flex items-center gap-1 text-xs text-blue-600">
                <Beef size={10} /> {Math.round(protein)}g prot
              </span>
            )}
            <span className="text-xs text-gray-400">
              {dish.ingredients.length} ingredient{dish.ingredients.length !== 1 ? 's' : ''}
              {dish.servings > 1 && ` · ${dish.servings} servings`}
            </span>
            {dish.nutrition_matched_ingredients != null && dish.nutrition_matched_ingredients > 0 && (
              <span className="text-xs text-green-600">
                ({dish.nutrition_matched_ingredients} matched)
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => setExpanded(!expanded)}
            className="w-6 h-6 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-400 flex items-center justify-center"
            title={expanded ? 'Collapse' : 'View details'}
          >
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          <button
            onClick={onEdit}
            className="w-6 h-6 rounded-md bg-gray-100 hover:bg-blue-100 text-gray-400 hover:text-blue-600 flex items-center justify-center"
            title="Edit dish"
          >
            <Pencil size={10} />
          </button>
          <button
            onClick={onDelete}
            className="w-6 h-6 rounded-md bg-gray-100 hover:bg-red-100 text-gray-400 hover:text-red-500 flex items-center justify-center"
            title="Delete dish"
          >
            <Trash2 size={10} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-gray-100 px-3 py-2 space-y-2">
          {/* Ingredients */}
          {dish.ingredients.length > 0 && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1">Ingredients</p>
              <div className="space-y-0.5">
                {dish.ingredients.map((ing, idx) => (
                  <div key={idx} className="text-xs text-gray-700 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-gray-300 flex-shrink-0" />
                    {ing.quantity} {ing.unit} {ing.name}
                    {ing.is_pantry_staple && <span className="text-gray-400">(pantry)</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Instructions */}
          {dish.instructions.length > 0 && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1">Instructions</p>
              <ol className="space-y-0.5 list-none">
                {dish.instructions.map((step, idx) => (
                  <li key={idx} className="text-xs text-gray-700 flex gap-1.5">
                    <span className="text-gray-400 flex-shrink-0">{idx + 1}.</span>
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {dish.notes && (
            <p className="text-xs text-gray-500 italic">{dish.notes}</p>
          )}
        </div>
      )}
    </div>
  )
}

export default function Dishes() {
  const { data: dishes, isLoading } = useDishes()
  const createDish = useCreateDish()
  const updateDish = useUpdateDish()
  const deleteDish = useDeleteDish()

  const [showForm, setShowForm] = useState(false)
  const [editingDish, setEditingDish] = useState<Dish | null>(null)
  const [search, setSearch] = useState('')
  const [filterCuisine, setFilterCuisine] = useState('')

  const filtered = (dishes || []).filter(d => {
    const matchSearch = !search || d.name.toLowerCase().includes(search.toLowerCase())
    const matchCuisine = !filterCuisine || d.cuisine === filterCuisine
    return matchSearch && matchCuisine
  })

  async function handleCreate(data: Omit<Dish, 'dish_id'>) {
    await createDish.mutateAsync(data)
    setShowForm(false)
  }

  async function handleUpdate(data: Omit<Dish, 'dish_id'>) {
    if (!editingDish) return
    await updateDish.mutateAsync({ id: editingDish.dish_id, data })
    setEditingDish(null)
  }

  async function handleDelete(dish: Dish) {
    if (!confirm(`Delete "${dish.name}"?`)) return
    await deleteDish.mutateAsync(dish.dish_id)
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-gray-900">Dishes</h1>
        <button
          onClick={() => setShowForm(true)}
          className="btn-primary text-sm flex items-center gap-1.5"
        >
          <Plus size={14} /> New Dish
        </button>
      </div>

      {/* Search + filter */}
      <div className="flex gap-2 mb-4">
        <input
          className="input flex-1 text-sm"
          placeholder="Search dishes..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input w-36 text-sm"
          value={filterCuisine}
          onChange={(e) => setFilterCuisine(e.target.value)}
        >
          <option value="">All cuisines</option>
          {CUISINES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {isLoading && (
        <div className="flex justify-center py-8">
          <Loader2 size={20} className="animate-spin text-remy-600" />
        </div>
      )}

      {!isLoading && filtered.length === 0 && (
        <div className="text-center py-12">
          <ChefHat size={32} className="mx-auto text-gray-300 mb-2" />
          <p className="text-gray-500 text-sm">
            {dishes?.length === 0 ? 'No dishes yet. Create your first dish!' : 'No dishes match your filters.'}
          </p>
        </div>
      )}

      <div className="space-y-2">
        {filtered.map(dish => (
          <DishCard
            key={dish.dish_id}
            dish={dish}
            onEdit={() => setEditingDish(dish)}
            onDelete={() => handleDelete(dish)}
          />
        ))}
      </div>

      {/* Create form modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowForm(false)} />
          <div className="relative bg-white w-full sm:w-[560px] rounded-t-2xl sm:rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="font-semibold text-gray-900 mb-4">New Dish</h2>
            <DishForm
              onSave={handleCreate}
              onCancel={() => setShowForm(false)}
              saving={createDish.isPending}
            />
          </div>
        </div>
      )}

      {/* Edit form modal */}
      {editingDish && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setEditingDish(null)} />
          <div className="relative bg-white w-full sm:w-[560px] rounded-t-2xl sm:rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="font-semibold text-gray-900 mb-4">Edit Dish</h2>
            <DishForm
              initial={editingDish}
              onSave={handleUpdate}
              onCancel={() => setEditingDish(null)}
              saving={updateDish.isPending}
            />
          </div>
        </div>
      )}
    </div>
  )
}
