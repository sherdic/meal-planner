import { useState } from 'react'
import { Plus, Edit2, Trash2, Loader2, Check } from 'lucide-react'
import { useBreakfasts, useCreateBreakfast, useUpdateBreakfast, useDeleteBreakfast } from '../api/meals'
import clsx from 'clsx'

type BreakfastItem = {
  breakfast_id: string
  name: string
  schedule_type: string
  calories: number
  protein_g: number
  prep_time_minutes: number
  notes?: string
  is_active: boolean
}

const DEFAULT_FORM = {
  name: '', calories: '', protein_g: '', prep_time_minutes: '',
  notes: '', is_active: true, schedule_type: 'WEEKDAY',
}

export default function Breakfasts() {
  const { data: weekdayBreakfasts, isLoading: wdLoading } = useBreakfasts('WEEKDAY')
  const { data: weekendBreakfasts, isLoading: weLoading } = useBreakfasts('WEEKEND')
  const createBreakfast = useCreateBreakfast()
  const updateBreakfast = useUpdateBreakfast()
  const deleteBreakfast = useDeleteBreakfast()

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<typeof DEFAULT_FORM>(DEFAULT_FORM)

  function resetForm() {
    setForm(DEFAULT_FORM)
    setEditingId(null)
    setShowForm(false)
  }

  function startEdit(item: BreakfastItem) {
    setForm({
      name: item.name,
      calories: String(item.calories),
      protein_g: String(item.protein_g),
      prep_time_minutes: String(item.prep_time_minutes),
      notes: item.notes || '',
      is_active: item.is_active,
      schedule_type: item.schedule_type,
    })
    setEditingId(item.breakfast_id)
    setShowForm(true)
  }

  async function handleSubmit() {
    const data = {
      ...form,
      calories: parseInt(form.calories),
      protein_g: parseFloat(form.protein_g),
      prep_time_minutes: parseInt(form.prep_time_minutes),
    }
    if (editingId) {
      await updateBreakfast.mutateAsync({ id: editingId, data })
    } else {
      await createBreakfast.mutateAsync(data)
    }
    resetForm()
  }

  const isLoading = wdLoading || weLoading
  const loading = createBreakfast.isPending || updateBreakfast.isPending || deleteBreakfast.isPending

  function BreakfastList({ items, title }: { items: unknown[]; title: string }) {
    return (
      <div className="card mb-4">
        <h2 className="font-semibold text-gray-800 mb-3">{title}</h2>
        {(items as BreakfastItem[]).length === 0 ? (
          <p className="text-gray-400 text-sm italic">No breakfasts added yet.</p>
        ) : (
          <div className="space-y-2">
            {(items as BreakfastItem[]).map((item) => (
              <div key={item.breakfast_id}
                className={clsx(
                  'flex items-center justify-between py-2 px-3 rounded-lg border',
                  item.is_active ? 'border-gray-200 bg-white' : 'border-gray-100 bg-gray-50 opacity-60'
                )}>
                <div>
                  <div className="flex items-center gap-2">
                    <span className={clsx('text-sm font-medium', !item.is_active && 'line-through text-gray-400')}>
                      {item.name}
                    </span>
                    {!item.is_active && <span className="text-xs text-gray-400">(inactive)</span>}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {item.calories} cal · {item.protein_g}g protein · {item.prep_time_minutes} min
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => startEdit(item)} className="btn-ghost p-1.5">
                    <Edit2 size={14} />
                  </button>
                  <button
                    onClick={() => deleteBreakfast.mutate(item.breakfast_id)}
                    className="btn-ghost p-1.5 text-red-400 hover:text-red-600"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-bold text-gray-900">Breakfast Options</h1>
        <button onClick={() => setShowForm(true)} className="btn-primary text-sm flex items-center gap-1.5">
          <Plus size={14} /> Add
        </button>
      </div>

      {isLoading && (
        <div className="flex justify-center py-8">
          <Loader2 size={20} className="animate-spin text-remy-600" />
        </div>
      )}

      {!isLoading && (
        <>
          <BreakfastList items={(weekdayBreakfasts || []) as unknown[]} title="Weekday Breakfasts" />
          <BreakfastList items={(weekendBreakfasts || []) as unknown[]} title="Weekend Breakfasts" />
        </>
      )}

      {/* Add/Edit form */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={resetForm} />
          <div className="relative bg-white w-full sm:w-[480px] rounded-t-2xl sm:rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="font-semibold text-gray-900 mb-4">
              {editingId ? 'Edit Breakfast' : 'Add Breakfast'}
            </h2>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Name</label>
                <input className="input" value={form.name}
                  onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Calories</label>
                  <input type="number" className="input" value={form.calories}
                    onChange={(e) => setForm(f => ({ ...f, calories: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Protein (g)</label>
                  <input type="number" step="0.1" className="input" value={form.protein_g}
                    onChange={(e) => setForm(f => ({ ...f, protein_g: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Prep Time (min)</label>
                  <input type="number" className="input" value={form.prep_time_minutes}
                    onChange={(e) => setForm(f => ({ ...f, prep_time_minutes: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Type</label>
                  <select className="input" value={form.schedule_type}
                    onChange={(e) => setForm(f => ({ ...f, schedule_type: e.target.value }))}>
                    <option value="WEEKDAY">Weekday</option>
                    <option value="WEEKEND">Weekend</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Notes (optional)</label>
                <textarea className="input resize-none" rows={2} value={form.notes}
                  onChange={(e) => setForm(f => ({ ...f, notes: e.target.value }))} />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.is_active}
                  onChange={(e) => setForm(f => ({ ...f, is_active: e.target.checked }))}
                  className="rounded" />
                <span className="text-sm text-gray-700">Active (included in rotation)</span>
              </label>
            </div>

            <div className="flex gap-3 mt-5">
              <button onClick={resetForm} className="btn-secondary flex-1">Cancel</button>
              <button
                onClick={handleSubmit}
                disabled={loading || !form.name}
                className="btn-primary flex-1 flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                {editingId ? 'Update' : 'Add'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
