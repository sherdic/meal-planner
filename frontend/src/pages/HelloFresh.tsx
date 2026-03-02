import { useState, useRef } from 'react'
import { Package, Plus, Trash2, ChefHat, CheckCircle, Clock, Truck, AlertCircle, Gift, X, Camera, Loader2, Pencil } from 'lucide-react'
import { apiClient } from '../api/client'
import {
  useHFBoxes,
  useCreateHFBox,
  useUpdateHFBox,
  useUpdateHFBoxStatus,
  useUpdateHFMealStatus,
  useUpdateHFFreeItemStatus,
  useDeleteHFBox,
  type HFBox,
  type HFFreeItem,
} from '../api/hellofresh'

const STATUS_LABELS: Record<string, string> = {
  upcoming: 'Upcoming',
  delivered: 'Delivered',
  done: 'All Cooked',
}

const STATUS_COLORS: Record<string, string> = {
  upcoming: 'bg-blue-100 text-blue-700',
  delivered: 'bg-green-100 text-green-700',
  done: 'bg-gray-100 text-gray-500',
}

const MEAL_STATUS_COLORS: Record<string, string> = {
  pending: 'text-orange-600',
  cooked: 'text-green-600',
  skipped: 'text-gray-400',
}

const FREE_ITEM_STATUS_COLORS: Record<string, string> = {
  pending: 'text-purple-500',
  used: 'text-green-600',
  skipped: 'text-gray-400',
}

const FREE_ITEM_TYPE_LABELS: Record<string, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  snack: 'Snack',
  dessert: 'Dessert',
  other: 'Free item',
}

const FREE_ITEM_TYPE_COLORS: Record<string, string> = {
  breakfast: 'bg-yellow-100 text-yellow-700',
  lunch: 'bg-blue-100 text-blue-700',
  snack: 'bg-orange-100 text-orange-700',
  dessert: 'bg-pink-100 text-pink-700',
  other: 'bg-purple-100 text-purple-700',
}

// ── Edit form for existing boxes ─────────────────────────────────────────

interface EditBoxFormProps {
  box: HFBox
  onClose: () => void
}

function EditBoxForm({ box, onClose }: EditBoxFormProps) {
  const updateBox = useUpdateHFBox()
  const [mealNames, setMealNames] = useState<string[]>(box.meals.map(m => m.name))
  const [notes, setNotes] = useState(box.notes ?? '')
  const [hasFreeItem, setHasFreeItem] = useState(!!box.free_item)
  const [freeItemName, setFreeItemName] = useState(box.free_item?.name ?? '')
  const [freeItemType, setFreeItemType] = useState<'breakfast' | 'snack' | 'dessert' | 'lunch' | 'other'>(
    (box.free_item?.meal_type as 'breakfast' | 'snack' | 'dessert' | 'lunch' | 'other') ?? 'snack'
  )

  function addMeal() { setMealNames(prev => [...prev, '']) }
  function removeMeal(idx: number) { setMealNames(prev => prev.filter((_, i) => i !== idx)) }
  function updateMeal(idx: number, val: string) {
    setMealNames(prev => { const n = [...prev]; n[idx] = val; return n })
  }

  async function handleSave() {
    // Preserve existing status for meals that already exist; new meals get 'pending'
    const meals = mealNames.filter(n => n.trim()).map((name, i) => ({
      name: name.trim(),
      status: (box.meals[i]?.name === name.trim() ? box.meals[i]?.status : 'pending') as 'pending' | 'cooked' | 'skipped',
      meal_id: box.meals[i]?.meal_id,
    }))
    const freeItem = hasFreeItem && freeItemName.trim()
      ? {
          name: freeItemName.trim(),
          meal_type: freeItemType,
          status: (box.free_item?.status ?? 'pending') as 'pending' | 'used' | 'skipped',
        }
      : undefined

    await updateBox.mutateAsync({
      delivery_date: box.delivery_date,
      box: { ...box, meals, free_item: freeItem, notes: notes.trim() || undefined },
    })
    onClose()
  }

  return (
    <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-3">
      <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide">Edit Box</p>

      {/* Meals */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Meals</label>
        {mealNames.map((name, i) => (
          <div key={i} className="flex items-center gap-2 mb-1">
            <input
              type="text"
              className="input flex-1 text-sm"
              placeholder={`Meal ${i + 1}`}
              value={name}
              onChange={e => updateMeal(i, e.target.value)}
            />
            {mealNames.length > 1 && (
              <button type="button" onClick={() => removeMeal(i)} className="text-gray-300 hover:text-red-400">
                <X size={15} />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={addMeal}
          className="flex items-center gap-1 text-xs text-gray-500 hover:text-red-600"
        >
          <Plus size={12} /> Add meal
        </button>
      </div>

      {/* Free item */}
      <div>
        <div className="flex items-center gap-2 mb-1">
          <input
            type="checkbox"
            id={`edit-fi-${box.delivery_date}`}
            checked={hasFreeItem}
            onChange={e => setHasFreeItem(e.target.checked)}
            className="rounded border-gray-300 text-purple-600"
          />
          <label htmlFor={`edit-fi-${box.delivery_date}`} className="text-xs font-medium text-gray-600 flex items-center gap-1">
            <Gift size={12} className="text-purple-500" /> Free item
          </label>
        </div>
        {hasFreeItem && (
          <div className="flex gap-2 pl-5">
            <input
              type="text"
              className="input flex-1 text-sm"
              placeholder="Free item name"
              value={freeItemName}
              onChange={e => setFreeItemName(e.target.value)}
            />
            <select
              className="input w-32 text-sm"
              value={freeItemType}
              onChange={e => setFreeItemType(e.target.value as typeof freeItemType)}
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="snack">Snack</option>
              <option value="dessert">Dessert</option>
              <option value="other">Other</option>
            </select>
          </div>
        )}
      </div>

      {/* Notes */}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Notes (optional)</label>
        <input
          type="text"
          className="input text-sm"
          placeholder="e.g. extra protein selected"
          value={notes}
          onChange={e => setNotes(e.target.value)}
        />
      </div>

      <div className="flex gap-2">
        <button
          onClick={handleSave}
          disabled={updateBox.isPending}
          className="btn-primary text-xs flex items-center gap-1"
        >
          {updateBox.isPending ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />}
          Save Changes
        </button>
        <button onClick={onClose} className="btn-secondary text-xs">Cancel</button>
      </div>
    </div>
  )
}

// ── Box card ──────────────────────────────────────────────────────────────

function BoxCard({ box }: { box: HFBox }) {
  const updateBoxStatus = useUpdateHFBoxStatus()
  const updateMealStatus = useUpdateHFMealStatus()
  const updateFreeItemStatus = useUpdateHFFreeItemStatus()
  const deleteBox = useDeleteHFBox()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editing, setEditing] = useState(false)

  const nextBoxStatus = box.status === 'upcoming' ? 'delivered' : box.status === 'delivered' ? 'done' : null

  return (
    <div className={`card mb-3 ${box.status === 'done' ? 'opacity-60' : ''}`}>
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <Package size={16} className="text-red-500 shrink-0" />
          <div>
            <div className="font-semibold text-gray-800 text-sm">
              Delivery: {new Date(box.delivery_date + 'T12:00:00').toLocaleDateString('en-US', {
                weekday: 'short', month: 'short', day: 'numeric'
              })}
            </div>
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[box.status]}`}>
              {STATUS_LABELS[box.status]}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {nextBoxStatus && (
            <button
              onClick={() => updateBoxStatus.mutate({ delivery_date: box.delivery_date, status: nextBoxStatus })}
              disabled={updateBoxStatus.isPending}
              className="btn-secondary text-xs flex items-center gap-1"
            >
              {nextBoxStatus === 'delivered' ? <Truck size={12} /> : <CheckCircle size={12} />}
              Mark {nextBoxStatus === 'delivered' ? 'Delivered' : 'Done'}
            </button>
          )}
          <button
            onClick={() => { setEditing(v => !v); setConfirmDelete(false) }}
            title="Edit box"
            className={`text-gray-400 hover:text-amber-500 transition-colors ${editing ? 'text-amber-500' : ''}`}
          >
            <Pencil size={14} />
          </button>
          {!confirmDelete ? (
            <button onClick={() => setConfirmDelete(true)} className="text-gray-400 hover:text-red-500">
              <Trash2 size={14} />
            </button>
          ) : (
            <div className="flex gap-1 items-center">
              <span className="text-xs text-gray-500">Delete?</span>
              <button onClick={() => deleteBox.mutate(box.delivery_date)} className="text-xs text-red-600 font-medium">Yes</button>
              <button onClick={() => setConfirmDelete(false)} className="text-xs text-gray-500">No</button>
            </div>
          )}
        </div>
      </div>

      {/* Inline edit form */}
      {editing && <EditBoxForm box={box} onClose={() => setEditing(false)} />}

      {/* Meals */}
      <div className="space-y-2">
        {box.meals.map((meal, i) => (
          <div key={i} className="flex items-center justify-between py-1 border-b border-gray-50 last:border-0">
            <div className="flex items-center gap-2">
              <ChefHat size={14} className={MEAL_STATUS_COLORS[meal.status]} />
              <span className={`text-sm ${meal.status === 'cooked' ? 'line-through text-gray-400' : 'text-gray-700'}`}>
                {meal.name}
              </span>
            </div>
            {box.status !== 'upcoming' && meal.status !== 'cooked' && (
              <div className="flex gap-2">
                <button
                  onClick={() => updateMealStatus.mutate({ delivery_date: box.delivery_date, meal_index: i, status: 'cooked' })}
                  className="text-xs text-green-600 hover:text-green-700 font-medium"
                >
                  Mark Cooked
                </button>
                {meal.status === 'pending' && (
                  <button
                    onClick={() => updateMealStatus.mutate({ delivery_date: box.delivery_date, meal_index: i, status: 'skipped' })}
                    className="text-xs text-gray-400 hover:text-gray-600"
                  >
                    Skip
                  </button>
                )}
              </div>
            )}
            {meal.status === 'cooked' && (
              <span className="text-xs text-green-600 flex items-center gap-1">
                <CheckCircle size={12} /> Cooked
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Free item */}
      {box.free_item && (
        <div className="mt-2 pt-2 border-t border-gray-100">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 flex-wrap">
              <Gift size={14} className={FREE_ITEM_STATUS_COLORS[box.free_item.status]} />
              <span className={`text-sm ${box.free_item.status === 'used' ? 'line-through text-gray-400' : 'text-gray-700'}`}>
                {box.free_item.name}
              </span>
              <span className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${FREE_ITEM_TYPE_COLORS[box.free_item.meal_type] || 'bg-purple-100 text-purple-700'}`}>
                {FREE_ITEM_TYPE_LABELS[box.free_item.meal_type] || box.free_item.meal_type}
              </span>
            </div>
            {box.status !== 'upcoming' && box.free_item.status !== 'used' && (
              <div className="flex gap-2">
                <button
                  onClick={() => updateFreeItemStatus.mutate({ delivery_date: box.delivery_date, status: 'used' })}
                  className="text-xs text-green-600 hover:text-green-700 font-medium"
                >
                  Mark Used
                </button>
                {box.free_item.status === 'pending' && (
                  <button
                    onClick={() => updateFreeItemStatus.mutate({ delivery_date: box.delivery_date, status: 'skipped' })}
                    className="text-xs text-gray-400 hover:text-gray-600"
                  >
                    Skip
                  </button>
                )}
              </div>
            )}
            {box.free_item.status === 'used' && (
              <span className="text-xs text-green-600 flex items-center gap-1">
                <CheckCircle size={12} /> Used
              </span>
            )}
          </div>
        </div>
      )}

      {/* Stats */}
      {box.meals.length > 0 && (
        <div className="mt-2 text-xs text-gray-400">
          {box.meals.filter(m => m.status === 'pending').length} pending ·{' '}
          {box.meals.filter(m => m.status === 'cooked').length} cooked
          {box.meals.filter(m => m.status === 'skipped').length > 0 &&
            ` · ${box.meals.filter(m => m.status === 'skipped').length} skipped`}
          {box.free_item && ` · 1 free item`}
        </div>
      )}

      {box.notes && (
        <p className="mt-2 text-xs text-gray-400 italic">{box.notes}</p>
      )}
    </div>
  )
}

interface AddBoxFormProps {
  onClose: () => void
  prefill?: { delivery_date?: string; meals?: string[]; free_item?: HFFreeItem | null }
}

function AddBoxForm({ onClose, prefill }: AddBoxFormProps) {
  const createBox = useCreateHFBox()
  const [deliveryDate, setDeliveryDate] = useState(() => {
    if (prefill?.delivery_date) return prefill.delivery_date
    // Default to next Monday
    const d = new Date()
    const day = d.getDay()
    const daysUntilMonday = day === 0 ? 1 : (8 - day) % 7 || 7
    d.setDate(d.getDate() + daysUntilMonday)
    return d.toISOString().split('T')[0]
  })
  const [status, setStatus] = useState<'upcoming' | 'delivered'>('upcoming')
  const [mealNames, setMealNames] = useState<string[]>(() => {
    if (prefill?.meals && prefill.meals.length > 0) return prefill.meals
    return ['', '', '']
  })
  const [notes, setNotes] = useState('')

  // Free item state
  const [hasFreeItem, setHasFreeItem] = useState(!!prefill?.free_item)
  const [freeItemName, setFreeItemName] = useState(prefill?.free_item?.name ?? '')
  const [freeItemType, setFreeItemType] = useState<'breakfast' | 'snack' | 'dessert' | 'lunch' | 'other'>(
    (prefill?.free_item?.meal_type as 'breakfast' | 'snack' | 'dessert' | 'lunch' | 'other') ?? 'snack'
  )

  function addMeal() {
    setMealNames(prev => [...prev, ''])
  }

  function removeMeal(idx: number) {
    setMealNames(prev => prev.filter((_, i) => i !== idx))
  }

  function updateMeal(idx: number, val: string) {
    setMealNames(prev => {
      const next = [...prev]
      next[idx] = val
      return next
    })
  }

  async function handleSubmit() {
    const meals = mealNames
      .filter(n => n.trim())
      .map(name => ({ name: name.trim(), status: 'pending' as const }))

    const freeItem = hasFreeItem && freeItemName.trim()
      ? { name: freeItemName.trim(), meal_type: freeItemType, status: 'pending' as const }
      : undefined

    await createBox.mutateAsync({
      delivery_date: deliveryDate,
      status,
      meals,
      free_item: freeItem,
      notes: notes.trim() || undefined,
    })
    onClose()
  }

  return (
    <div className="card mb-4 border-2 border-red-200">
      <h3 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
        <Plus size={16} className="text-red-500" /> Add HelloFresh Delivery
      </h3>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Delivery Date</label>
            <input
              type="date"
              className="input"
              value={deliveryDate}
              onChange={e => setDeliveryDate(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Status</label>
            <select
              className="input"
              value={status}
              onChange={e => setStatus(e.target.value as 'upcoming' | 'delivered')}
            >
              <option value="upcoming">Upcoming</option>
              <option value="delivered">Already Delivered</option>
            </select>
          </div>
        </div>

        {/* Meals — dynamic list */}
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">
            Meals <span className="text-gray-400">(recipe names from HelloFresh)</span>
          </label>
          {mealNames.map((name, i) => (
            <div key={i} className="flex items-center gap-2 mb-1">
              <input
                type="text"
                className="input flex-1"
                placeholder={`Meal ${i + 1} — e.g. "Crispy Chicken Tacos"`}
                value={name}
                onChange={e => updateMeal(i, e.target.value)}
              />
              {mealNames.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeMeal(i)}
                  className="text-gray-300 hover:text-red-400 shrink-0"
                  title="Remove meal"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={addMeal}
            className="mt-1 flex items-center gap-1 text-xs text-gray-500 hover:text-red-600 transition-colors"
          >
            <Plus size={13} /> Add another meal
          </button>
        </div>

        {/* Free item */}
        <div>
          <div className="flex items-center gap-2 mb-2">
            <input
              type="checkbox"
              id="hasFreeItem"
              checked={hasFreeItem}
              onChange={e => setHasFreeItem(e.target.checked)}
              className="rounded border-gray-300 text-purple-600"
            />
            <label htmlFor="hasFreeItem" className="text-xs font-medium text-gray-600 flex items-center gap-1">
              <Gift size={13} className="text-purple-500" /> Include free item this week
            </label>
          </div>
          {hasFreeItem && (
            <div className="flex gap-2 pl-5">
              <input
                type="text"
                className="input flex-1"
                placeholder='Free item name — e.g. "Blueberry Granola"'
                value={freeItemName}
                onChange={e => setFreeItemName(e.target.value)}
              />
              <select
                className="input w-36"
                value={freeItemType}
                onChange={e => setFreeItemType(e.target.value as typeof freeItemType)}
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="snack">Snack</option>
                <option value="dessert">Dessert</option>
                <option value="other">Other</option>
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Notes (optional)</label>
          <input
            type="text"
            className="input"
            placeholder="e.g. extra protein selected"
            value={notes}
            onChange={e => setNotes(e.target.value)}
          />
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleSubmit}
            disabled={createBox.isPending || !deliveryDate}
            className="btn-primary text-sm"
          >
            {createBox.isPending ? 'Saving…' : 'Add Box'}
          </button>
          <button onClick={onClose} className="btn-secondary text-sm">Cancel</button>
        </div>
        {createBox.isError && (
          <p className="text-xs text-red-500">Error saving box — maybe that date already exists?</p>
        )}
      </div>
    </div>
  )
}

export default function HelloFreshPage() {
  const { data, isLoading, error } = useHFBoxes()
  const [showAddForm, setShowAddForm] = useState(false)
  const [importPrefill, setImportPrefill] = useState<{ delivery_date?: string; meals?: string[]; free_item?: HFFreeItem | null } | undefined>()
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const boxes = data?.boxes || []
  const activeBoxes = boxes.filter(b => b.status !== 'done')
  const doneBoxes = boxes.filter(b => b.status === 'done')
  const pendingMeals = boxes.flatMap(b =>
    b.meals
      .map((m, i) => ({ ...m, box: b, index: i }))
      .filter(m => m.status === 'pending' && b.status !== 'upcoming')
  )
  const pendingFreeItems = boxes
    .filter(b => b.status !== 'upcoming' && b.free_item?.status === 'pending')
    .map(b => b.free_item!)

  async function handleScreenshotImport(file: File) {
    setImporting(true)
    setImportError(null)
    try {
      const formData = new FormData()
      formData.append('image', file)
      const res = await apiClient.post('/hellofresh/import-from-screenshot', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setImportPrefill(res.data)
      setShowAddForm(true)
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail
        || 'Could not read the screenshot. Try a clearer image of your HelloFresh delivery page.'
      setImportError(msg)
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <Package size={20} className="text-red-500" />
          <h1 className="text-xl font-bold text-gray-900">HelloFresh Boxes</h1>
        </div>
        <div className="flex items-center gap-2">
          {/* Screenshot import */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0]
              if (f) handleScreenshotImport(f)
              e.target.value = ''
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="btn-secondary text-sm flex items-center gap-1.5"
            title="Import from screenshot"
          >
            {importing ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
            {importing ? 'Reading…' : 'Import Photo'}
          </button>
          <button
            onClick={() => { setImportPrefill(undefined); setShowAddForm(true) }}
            className="btn-primary text-sm flex items-center gap-2"
          >
            <Plus size={14} /> Add Delivery
          </button>
        </div>
      </div>

      {importError && (
        <div className="flex items-center gap-2 text-red-500 text-sm mb-4 bg-red-50 border border-red-200 rounded-lg p-3">
          <AlertCircle size={14} className="shrink-0" /> {importError}
        </div>
      )}

      {/* Pending meals callout */}
      {(pendingMeals.length > 0 || pendingFreeItems.length > 0) && (
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 mb-4 flex items-start gap-2">
          <Clock size={16} className="text-orange-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-orange-800">
              {pendingMeals.length + pendingFreeItems.length} item{pendingMeals.length + pendingFreeItems.length > 1 ? 's' : ''} ready to cook
            </p>
            <p className="text-xs text-orange-600 mt-0.5">
              {[
                ...pendingMeals.map(m => m.name),
                ...pendingFreeItems.map(fi => `${fi.name} (${FREE_ITEM_TYPE_LABELS[fi.meal_type] || fi.meal_type})`),
              ].join(' · ')}
            </p>
          </div>
        </div>
      )}

      {showAddForm && (
        <AddBoxForm
          prefill={importPrefill}
          onClose={() => { setShowAddForm(false); setImportPrefill(undefined) }}
        />
      )}

      {isLoading && (
        <div className="text-center text-gray-400 py-8">Loading…</div>
      )}

      {error && (
        <div className="flex items-center gap-2 text-red-500 text-sm mb-4">
          <AlertCircle size={14} /> Failed to load HF boxes
        </div>
      )}

      {!isLoading && boxes.length === 0 && !showAddForm && (
        <div className="text-center py-12 text-gray-400">
          <Package size={40} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium">No HelloFresh boxes yet</p>
          <p className="text-sm mt-1">Add your upcoming delivery to see meals here</p>
          <button
            onClick={() => setShowAddForm(true)}
            className="btn-primary text-sm mt-4"
          >
            Add First Delivery
          </button>
        </div>
      )}

      {/* Active boxes */}
      {activeBoxes.length > 0 && (
        <div>
          <h2 className="text-sm font-medium text-gray-500 uppercase tracking-wide mb-2">Active & Upcoming</h2>
          {activeBoxes.map(box => (
            <BoxCard key={box.delivery_date} box={box} />
          ))}
        </div>
      )}

      {/* Past boxes */}
      {doneBoxes.length > 0 && (
        <div className="mt-4">
          <h2 className="text-sm font-medium text-gray-500 uppercase tracking-wide mb-2">Past Boxes</h2>
          {doneBoxes.map(box => (
            <BoxCard key={box.delivery_date} box={box} />
          ))}
        </div>
      )}
    </div>
  )
}
