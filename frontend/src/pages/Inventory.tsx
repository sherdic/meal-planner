import { useState, useRef } from 'react'
import { Plus, Package, Star, Loader2, Search, ShoppingCart, Receipt, CheckCircle, X, Pencil, Check, ScanLine } from 'lucide-react'
import { useInventory, useAddInventoryItem, useAdjustInventory, useTogglePantryStaple, useToggleAlwaysStock, useUpdateInventoryItem } from '../api/inventory'
import { apiClient } from '../api/client'
import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import BarcodeScanner, { type KrogerProduct } from '../components/BarcodeScanner'

type InventoryItem = {
  ingredient_id: string
  name: string
  quantity: number
  unit: string
  is_pantry_staple: boolean
  always_stock: boolean
  track_inventory: boolean
  expiration_date?: string
  serving_size?: string
  calories_per_serving?: number
  protein_g?: number
  carbs_g?: number
  fat_g?: number
  preferred_brand?: string
  preferred_size?: string
  preferred_kroger_upc?: string
}

export default function Inventory() {
  const { data: items, isLoading } = useInventory()
  const addItem = useAddInventoryItem()
  const adjustItem = useAdjustInventory()
  const toggleStaple = useTogglePantryStaple()
  const toggleAlwaysStock = useToggleAlwaysStock()
  const updateItem = useUpdateInventoryItem()
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({
    name: '', quantity: '', unit: '', is_pantry_staple: false,
    serving_size: '', calories_per_serving: '', protein_g: '', carbs_g: '', fat_g: '',
    preferred_brand: '', preferred_size: '',
  })
  const [pantryOnly, setPantryOnly] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState({ name: '', unit: '', preferred_brand: '', preferred_size: '' })

  // Barcode scanner state
  const [showScanner, setShowScanner] = useState(false)
  const [scannedProduct, setScannedProduct] = useState<{ product: KrogerProduct; upc: string } | null>(null)
  const [scanAddForm, setScanAddForm] = useState({ name: '', quantity: '1', unit: 'each' })
  const [scanAdding, setScanAdding] = useState(false)

  // Receipt upload state
  const [receiptParsing, setReceiptParsing] = useState(false)
  const [receiptItems, setReceiptItems] = useState<{ name: string; quantity: number; unit: string; price?: number; selected: boolean }[] | null>(null)
  const [receiptConfirming, setReceiptConfirming] = useState(false)

  async function handleReceiptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setReceiptParsing(true)
    setReceiptItems(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await apiClient.post('/inventory/receipt', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      const parsed = (res.data.items as { name: string; quantity: number; unit: string; price?: number }[])
        .map(i => ({ ...i, selected: true }))
      setReceiptItems(parsed)
    } catch (err) {
      alert('Could not parse receipt. Try a clearer photo.')
    } finally {
      setReceiptParsing(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleReceiptConfirm() {
    if (!receiptItems) return
    const toAdd = receiptItems.filter(i => i.selected)
    if (!toAdd.length) { setReceiptItems(null); return }
    setReceiptConfirming(true)
    try {
      await apiClient.post('/inventory/receipt/confirm', toAdd.map(({ name, quantity, unit }) => ({ name, quantity, unit })))
      qc.invalidateQueries({ queryKey: ['inventory'] })
      setReceiptItems(null)
    } catch {
      alert('Failed to save items.')
    } finally {
      setReceiptConfirming(false)
    }
  }

  function handleScanResult(product: KrogerProduct, upc: string) {
    setShowScanner(false)
    setScannedProduct({ product, upc })
    // Pre-fill add form from Kroger product data
    const name = product.name || ''
    setScanAddForm({
      name: name.length > 50 ? name.slice(0, 50) : name,
      quantity: '1',
      unit: product.size ? 'pkg' : 'each',
    })
  }

  async function handleScanAdd() {
    if (!scannedProduct) return
    setScanAdding(true)
    try {
      const { product, upc } = scannedProduct
      const ni = product.nutrition
      await addItem.mutateAsync({
        name: scanAddForm.name,
        quantity: parseFloat(scanAddForm.quantity) || 1,
        unit: scanAddForm.unit,
        is_pantry_staple: false,
        preferred_brand: product.brand || undefined,
        preferred_size: product.size || undefined,
        preferred_kroger_upc: upc,
        serving_size: ni?.serving_size || undefined,
        calories_per_serving: ni?.calories || undefined,
        protein_g: ni?.protein_g || undefined,
        carbs_g: ni?.carbs_g || undefined,
        fat_g: ni?.fat_g || undefined,
      })
      setScannedProduct(null)
    } finally {
      setScanAdding(false)
    }
  }

  const filtered = ((items || []) as InventoryItem[]).filter((item) => {
    const matchSearch = !search || item.name.toLowerCase().includes(search.toLowerCase())
    const matchPantry = !pantryOnly || item.is_pantry_staple
    return matchSearch && matchPantry
  })

  async function handleAdd() {
    await addItem.mutateAsync({
      ...form,
      quantity: parseFloat(form.quantity) || 0,
      calories_per_serving: form.calories_per_serving ? parseFloat(form.calories_per_serving) : undefined,
      protein_g: form.protein_g ? parseFloat(form.protein_g) : undefined,
      carbs_g: form.carbs_g ? parseFloat(form.carbs_g) : undefined,
      fat_g: form.fat_g ? parseFloat(form.fat_g) : undefined,
      serving_size: form.serving_size || undefined,
      preferred_brand: form.preferred_brand || undefined,
      preferred_size: form.preferred_size || undefined,
    })
    setForm({ name: '', quantity: '', unit: '', is_pantry_staple: false, serving_size: '', calories_per_serving: '', protein_g: '', carbs_g: '', fat_g: '', preferred_brand: '', preferred_size: '' })
    setShowForm(false)
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-gray-900">Inventory</h1>
        <div className="flex gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={receiptParsing}
            className="btn-secondary text-sm flex items-center gap-1.5"
            title="Upload grocery receipt to auto-add items"
          >
            {receiptParsing ? <Loader2 size={14} className="animate-spin" /> : <Receipt size={14} />}
            Receipt
          </button>
          <input ref={fileInputRef} type="file" accept="image/*,application/pdf,.pdf" className="hidden" onChange={handleReceiptUpload} />
          <button
            onClick={() => setShowScanner(true)}
            className="btn-secondary text-sm flex items-center gap-1.5"
            title="Scan barcode to add item"
          >
            <ScanLine size={14} /> Scan
          </button>
          <button onClick={() => setShowForm(true)} className="btn-primary text-sm flex items-center gap-1.5">
            <Plus size={14} /> Add
          </button>
        </div>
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
              className="py-2.5 px-3 bg-white rounded-lg border border-gray-200">
              {editingId === item.ingredient_id ? (
                /* Inline edit form */
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <input
                      className="input flex-1 text-sm py-1 px-2 h-8"
                      value={editForm.name}
                      onChange={(e) => setEditForm(f => ({ ...f, name: e.target.value }))}
                      placeholder="Name"
                      autoFocus
                    />
                    <input
                      className="input w-20 text-sm py-1 px-2 h-8"
                      value={editForm.unit}
                      onChange={(e) => setEditForm(f => ({ ...f, unit: e.target.value }))}
                      placeholder="Unit"
                    />
                    <button
                      onClick={async () => {
                        await updateItem.mutateAsync({
                          id: item.ingredient_id,
                          data: {
                            ...item,
                            name: editForm.name.trim() || item.name,
                            unit: editForm.unit.trim() || item.unit,
                            preferred_brand: editForm.preferred_brand || undefined,
                            preferred_size: editForm.preferred_size || undefined,
                          },
                        })
                        setEditingId(null)
                      }}
                      disabled={updateItem.isPending}
                      className="w-7 h-7 rounded-md bg-green-100 text-green-600 hover:bg-green-200 flex items-center justify-center flex-shrink-0"
                      title="Save"
                    >
                      {updateItem.isPending ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                    </button>
                    <button
                      onClick={() => setEditingId(null)}
                      className="w-7 h-7 rounded-md bg-gray-100 text-gray-500 hover:bg-gray-200 flex items-center justify-center flex-shrink-0"
                      title="Cancel"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      className="input flex-1 text-xs py-1 px-2 h-7"
                      value={editForm.preferred_brand}
                      onChange={(e) => setEditForm(f => ({ ...f, preferred_brand: e.target.value }))}
                      placeholder="Preferred brand (optional)"
                    />
                    <input
                      className="input w-28 text-xs py-1 px-2 h-7"
                      value={editForm.preferred_size}
                      onChange={(e) => setEditForm(f => ({ ...f, preferred_size: e.target.value }))}
                      placeholder="Size (e.g. 32 oz)"
                    />
                  </div>
                </div>
              ) : (
                /* Normal row */
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    {/* Kroger product image (when UPC is linked) */}
                    {item.preferred_kroger_upc && (
                      <img
                        src={`https://www.kroger.com/product/images/thumbnail/front/${item.preferred_kroger_upc}`}
                        alt={item.name}
                        className="w-9 h-9 object-contain rounded bg-white border border-gray-100 flex-shrink-0"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                      />
                    )}
                    {item.is_pantry_staple && !item.preferred_kroger_upc && (
                      <Star size={12} className="text-amber-400 flex-shrink-0" fill="currentColor" />
                    )}
                    {item.is_pantry_staple && item.preferred_kroger_upc && (
                      <Star size={10} className="text-amber-400 flex-shrink-0 -ml-1" fill="currentColor" />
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
                      <div className="text-xs text-gray-400">
                        {item.quantity} {item.unit}
                        {item.calories_per_serving && (
                          <span className="ml-2 text-gray-300">· {item.calories_per_serving} cal/{item.serving_size || 'serving'}</span>
                        )}
                        {item.preferred_brand && (
                          <span className="ml-2 text-gray-300">· {item.preferred_brand}{item.preferred_size ? ` ${item.preferred_size}` : ''}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 flex-shrink-0">
                    {/* Edit name/unit */}
                    <button
                      onClick={() => { setEditingId(item.ingredient_id); setEditForm({ name: item.name, unit: item.unit, preferred_brand: item.preferred_brand || '', preferred_size: item.preferred_size || '' }) }}
                      title="Edit name/unit"
                      className="w-6 h-6 rounded-md bg-gray-100 hover:bg-gray-200 text-gray-400 hover:text-gray-600 flex items-center justify-center"
                    >
                      <Pencil size={10} />
                    </button>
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
              )}
            </div>
          ))}
        </div>
      )}

      {/* Receipt confirmation modal */}
      {receiptItems && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setReceiptItems(null)} />
          <div className="relative bg-white w-full sm:w-[480px] rounded-t-2xl sm:rounded-2xl p-6 shadow-xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-semibold text-gray-900">Receipt Items</h2>
              <button onClick={() => setReceiptItems(null)} className="text-gray-400 hover:text-gray-600">
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-3">Uncheck items you don't want to add.</p>
            <div className="overflow-y-auto flex-1 space-y-2 mb-4">
              {receiptItems.map((item, idx) => (
                <div key={idx} className="flex items-center gap-3 py-2 px-3 bg-gray-50 rounded-lg">
                  <input
                    type="checkbox"
                    checked={item.selected}
                    onChange={() => setReceiptItems(prev => prev!.map((it, i) => i === idx ? { ...it, selected: !it.selected } : it))}
                    className="flex-shrink-0"
                  />
                  <span className="flex-1 text-sm text-gray-800 truncate">{item.name}</span>
                  <input
                    type="number"
                    step="0.1"
                    value={item.quantity}
                    onChange={(e) => setReceiptItems(prev => prev!.map((it, i) => i === idx ? { ...it, quantity: parseFloat(e.target.value) || 0 } : it))}
                    className="input w-16 text-xs py-1 px-2"
                  />
                  <input
                    value={item.unit}
                    onChange={(e) => setReceiptItems(prev => prev!.map((it, i) => i === idx ? { ...it, unit: e.target.value } : it))}
                    className="input w-14 text-xs py-1 px-2"
                    placeholder="unit"
                  />
                  {item.price != null && (
                    <span className="text-xs text-gray-400 flex-shrink-0">${item.price.toFixed(2)}</span>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-3">
              <button onClick={() => setReceiptItems(null)} className="btn-secondary flex-1">Cancel</button>
              <button
                onClick={handleReceiptConfirm}
                disabled={receiptConfirming || !receiptItems.some(i => i.selected)}
                className="btn-primary flex-1 flex items-center justify-center gap-1.5"
              >
                {receiptConfirming ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                Add {receiptItems.filter(i => i.selected).length} items
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add form modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowForm(false)} />
          <div className="relative bg-white w-full sm:w-[440px] rounded-t-2xl sm:rounded-2xl p-6 shadow-xl max-h-[90vh] overflow-y-auto">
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

              {/* Preferred purchase info */}
              <div className="pt-2 border-t border-gray-100">
                <p className="text-xs font-medium text-gray-500 mb-2">Preferred purchase (optional)</p>
                <div className="flex gap-2">
                  <input className="input flex-1 text-sm" placeholder="Brand (e.g. Kroger Simple Truth)"
                    value={form.preferred_brand}
                    onChange={(e) => setForm(f => ({ ...f, preferred_brand: e.target.value }))} />
                  <input className="input w-28 text-sm" placeholder="Size (e.g. 32 oz)"
                    value={form.preferred_size}
                    onChange={(e) => setForm(f => ({ ...f, preferred_size: e.target.value }))} />
                </div>
              </div>

              {/* Nutrition fields */}
              <div className="pt-2 border-t border-gray-100">
                <p className="text-xs font-medium text-gray-500 mb-2">Nutrition per serving (optional)</p>
                <div className="flex gap-2 mb-2">
                  <input className="input flex-1 text-sm" placeholder="Serving size (e.g. 1 cup)"
                    value={form.serving_size}
                    onChange={(e) => setForm(f => ({ ...f, serving_size: e.target.value }))} />
                </div>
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
            </div>
            <div className="flex gap-3 mt-4">
              <button onClick={() => setShowForm(false)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={handleAdd} disabled={!form.name} className="btn-primary flex-1">Add</button>
            </div>
          </div>
        </div>
      )}

      {/* Barcode scanner modal */}
      {showScanner && (
        <BarcodeScanner
          onResult={handleScanResult}
          onClose={() => setShowScanner(false)}
        />
      )}

      {/* Scanned product confirmation modal */}
      {scannedProduct && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={() => setScannedProduct(null)} />
          <div className="relative bg-white w-full sm:w-[440px] rounded-t-2xl sm:rounded-2xl p-6 shadow-xl">
            <div className="flex items-start justify-between mb-4">
              <h2 className="font-semibold text-gray-900">Add Scanned Item</h2>
              <button onClick={() => setScannedProduct(null)} className="text-gray-400 hover:text-gray-600">
                <X size={16} />
              </button>
            </div>

            {/* Product preview */}
            <div className="flex gap-3 mb-4 p-3 bg-gray-50 rounded-lg">
              {scannedProduct.product.image_url && (
                <img
                  src={scannedProduct.product.image_url}
                  alt={scannedProduct.product.name}
                  className="w-16 h-16 object-contain rounded bg-white border border-gray-200 flex-shrink-0"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 leading-tight">{scannedProduct.product.name}</p>
                {scannedProduct.product.brand && <p className="text-xs text-gray-500 mt-0.5">{scannedProduct.product.brand}</p>}
                {scannedProduct.product.size && <p className="text-xs text-gray-400">{scannedProduct.product.size}</p>}
                {scannedProduct.product.nutrition?.calories != null && (
                  <p className="text-xs text-gray-400 mt-1">
                    {scannedProduct.product.nutrition.calories} cal
                    {scannedProduct.product.nutrition.serving_size && ` / ${scannedProduct.product.nutrition.serving_size}`}
                  </p>
                )}
              </div>
            </div>

            {/* Editable fields */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Name in inventory</label>
                <input
                  className="input"
                  value={scanAddForm.name}
                  onChange={(e) => setScanAddForm(f => ({ ...f, name: e.target.value }))}
                  autoFocus
                />
              </div>
              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-gray-600 mb-1">Quantity</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    className="input"
                    value={scanAddForm.quantity}
                    onChange={(e) => setScanAddForm(f => ({ ...f, quantity: e.target.value }))}
                  />
                </div>
                <div className="w-24">
                  <label className="block text-xs font-medium text-gray-600 mb-1">Unit</label>
                  <input
                    className="input"
                    value={scanAddForm.unit}
                    onChange={(e) => setScanAddForm(f => ({ ...f, unit: e.target.value }))}
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-3 mt-4">
              <button onClick={() => setScannedProduct(null)} className="btn-secondary flex-1">Cancel</button>
              <button
                onClick={handleScanAdd}
                disabled={scanAdding || !scanAddForm.name}
                className="btn-primary flex-1 flex items-center justify-center gap-1.5"
              >
                {scanAdding ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                Add to Inventory
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
