import { useState } from 'react'
import { Plus, Package, Star, Loader2, Search, ShoppingCart } from 'lucide-react'
import { useInventory, useAddInventoryItem, useAdjustInventory, useTogglePantryStaple, useToggleAlwaysStock } from '../api/inventory'
import clsx from 'clsx'

type InventoryItem = {
  ingredient_id: string
  name: string
  quantity: number
  unit: string
  is_pantry_staple: boolean
  always_stock: boolean
  track_inventory: boolean
  expiration_date?: string
}

export default function Inventory() {
  const { data: items, isLoading } = useInventory()
  const addItem = useAddInventoryItem()
  const adjustItem = useAdjustInventory()
  const toggleStaple = useTogglePantryStaple()
  const toggleAlwaysStock = useToggleAlwaysStock()

  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', quantity: '', unit: '', is_pantry_staple: false })
  const [pantryOnly, setPantryOnly] = useState(false)

  const filtered = ((items || []) as InventoryItem[]).filter((item) => {
    const matchSearch = !search || item.name.toLowerCase().includes(search.toLowerCase())
    const matchPantry = !pantryOnly || item.is_pantry_staple
    return matchSearch && matchPantry
  })

  async function handleAdd() {
    await addItem.mutateAsync({
      ...form,
      quantity: parseFloat(form.quantity) || 0,
    })
    setForm({ name: '', quantity: '', unit: '', is_pantry_staple: false })
    setShowForm(false)
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-gray-900">Inventory</h1>
        <button onClick={() => setShowForm(true)} className="btn-primary text-sm flex items-center gap-1.5">
          <Plus size={14} /> Add
        </button>
      </div>

      {/* Search + filter */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="input pl-8"
            placeholder="Search ingredients..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button
          onClick={() => setPantryOnly(!pantryOnly)}
          className={clsx('btn-secondary text-xs px-3', pantryOnly && 'bg-amber-50 border-amber-300 text-amber-700')}
        >
          <Star size={12} className="inline mr-1" /> Staples
        </button>
      </div>

      {isLoading && (
        <div className="flex justify-center py-8">
          <Loader2 size={20} className="animate-spin text-remy-600" />
        </div>
      )}

      {!isLoading && filtered.length === 0 && (
        <div className="text-center py-12">
          <Package size={32} className="mx-auto text-gray-300 mb-2" />
          <p className="text-gray-500">No items found.</p>
        </div>
      )}

      {!isLoading && (
        <div className="space-y-2">
          {filtered.map((item) => (
            <div key={item.ingredient_id}
              className="flex items-center justify-between py-2.5 px-3 bg-white rounded-lg border border-gray-200">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                {item.is_pantry_staple && (
                  <Star size={12} className="text-amber-400 flex-shrink-0" fill="currentColor" />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium text-gray-800 truncate">{item.name}</span>
                    {item.always_stock && (
                      <span className="text-xs bg-green-50 text-green-600 border border-green-200 rounded px-1 flex-shrink-0">
                        Kroger skip
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-400">{item.quantity} {item.unit}</div>
                </div>
              </div>

              <div className="flex items-center gap-1 flex-shrink-0">
                {/* Adjust qty */}
                <button
                  onClick={() => adjustItem.mutate({ id: item.ingredient_id, delta: -1 })}
                  className="w-6 h-6 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-bold flex items-center justify-center"
                >−</button>
                <button
                  onClick={() => adjustItem.mutate({ id: item.ingredient_id, delta: 1 })}
                  className="w-6 h-6 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-bold flex items-center justify-center"
                >+</button>
                {/* Toggle staple */}
                <button
                  onClick={() => toggleStaple.mutate(item.ingredient_id)}
                  title={item.is_pantry_staple ? 'Pantry staple' : 'Mark as pantry staple'}
                  className={clsx(
                    'w-6 h-6 rounded-md flex items-center justify-center transition-colors',
                    item.is_pantry_staple ? 'bg-amber-100 text-amber-600' : 'bg-gray-100 text-gray-400'
                  )}
                >
                  <Star size={11} />
                </button>
                {/* Toggle always stock (skip Kroger cart) */}
                <button
                  onClick={() => toggleAlwaysStock.mutate(item.ingredient_id)}
                  title={item.always_stock ? 'Always stocked — skips Kroger cart' : 'Mark as always stocked (skip Kroger)'}
                  className={clsx(
                    'w-6 h-6 rounded-md flex items-center justify-center transition-colors',
                    item.always_stock ? 'bg-green-100 text-green-600' : 'bg-gray-100 text-gray-400'
                  )}
                >
                  <ShoppingCart size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add form modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowForm(false)} />
          <div className="relative bg-white w-full sm:w-96 rounded-t-2xl sm:rounded-2xl p-6 shadow-xl">
            <h2 className="font-semibold text-gray-900 mb-4">Add Inventory Item</h2>
            <div className="space-y-3">
              <input className="input" placeholder="Name" value={form.name}
                onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} />
              <div className="flex gap-2">
                <input type="number" step="0.1" className="input flex-1" placeholder="Quantity"
                  value={form.quantity}
                  onChange={(e) => setForm(f => ({ ...f, quantity: e.target.value }))} />
                <input className="input w-20" placeholder="Unit" value={form.unit}
                  onChange={(e) => setForm(f => ({ ...f, unit: e.target.value }))} />
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.is_pantry_staple}
                  onChange={(e) => setForm(f => ({ ...f, is_pantry_staple: e.target.checked }))} />
                <span className="text-sm">Pantry staple (always stocked)</span>
              </label>
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => setShowForm(false)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={handleAdd} disabled={!form.name} className="btn-primary flex-1">Add</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
