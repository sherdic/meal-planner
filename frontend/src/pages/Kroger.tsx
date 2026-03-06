import { useState } from 'react'
import { ShoppingCart, Loader2, CheckCircle, AlertCircle, Trash2, ExternalLink, Search, Plus } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../api/client'
import { useWeekStore } from '../store/weekStore'
import clsx from 'clsx'

interface CartItem {
  name: string
  quantity: number
  unit: string
  upc?: string
  kroger_name?: string
  kroger_price?: number
  week_id?: string
  added_date: string
}

function useKrogerStatus() {
  return useQuery({
    queryKey: ['kroger-status'],
    queryFn: async () => {
      const res = await apiClient.get('/kroger/status')
      return res.data as { connected: boolean }
    },
  })
}

function useCartItems(days = 14) {
  return useQuery({
    queryKey: ['kroger-cart', days],
    queryFn: async () => {
      const res = await apiClient.get('/kroger/cart/items', { params: { days } })
      return res.data.items as CartItem[]
    },
  })
}

export default function Kroger() {
  const { weekId } = useWeekStore()
  const qc = useQueryClient()
  const { data: status } = useKrogerStatus()
  const { data: cartItems, isLoading: loadingCart } = useCartItems()
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResult, setSearchResult] = useState<null | {
    found: boolean
    product?: {
      product_id?: string
      name?: string
      brand?: string
      price?: number
      upc?: string
      image_url?: string
      size?: string
      nutrition?: {
        calories?: number
        serving_size?: string
        protein_g?: number
        carbs_g?: number
        fat_g?: number
      }
    }
  }>(null)
  const [searching, setSearching] = useState(false)
  const [addingToCart, setAddingToCart] = useState(false)
  const [addingFromPlan, setAddingFromPlan] = useState(false)
  const [addResult, setAddResult] = useState<null | { added: number; not_found: string[]; message: string }>(null)

  const clearCart = useMutation({
    mutationFn: async () => {
      await apiClient.delete('/kroger/cart/items')
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['kroger-cart'] })
    },
  })

  async function handleAddFromPlan() {
    setAddingFromPlan(true)
    setAddResult(null)
    try {
      const res = await apiClient.post(`/kroger/cart/add-from-plan?week_id=${weekId}`)
      setAddResult(res.data)
      qc.invalidateQueries({ queryKey: ['kroger-cart'] })
    } catch {
      // Error toast handled by global interceptor
    } finally {
      setAddingFromPlan(false)
    }
  }

  async function handleSearch() {
    if (!searchQuery.trim()) return
    setSearching(true)
    setSearchResult(null)
    try {
      const res = await apiClient.get('/kroger/products/search', { params: { q: searchQuery } })
      setSearchResult(res.data)
    } finally {
      setSearching(false)
    }
  }

  async function handleAddSearchResult() {
    if (!searchResult?.product?.upc) return
    setAddingToCart(true)
    try {
      await apiClient.post('/kroger/cart/add-single', {
        upc: searchResult.product.upc,
        name: searchQuery,
        quantity: 1,
        kroger_name: searchResult.product.name,
        kroger_price: searchResult.product.price,
      })
      qc.invalidateQueries({ queryKey: ['kroger-cart'] })
    } finally {
      setAddingToCart(false)
    }
  }

  const connected = status?.connected ?? false

  // Group cart items by date
  const itemsByDate = (cartItems || []).reduce((acc, item) => {
    const key = item.added_date
    if (!acc[key]) acc[key] = []
    acc[key].push(item)
    return acc
  }, {} as Record<string, CartItem[]>)

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-gray-900">Kroger Cart</h1>
        <a
          href="https://www.kroger.com/cart"
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary text-sm flex items-center gap-1.5"
        >
          <ExternalLink size={14} /> Open Kroger
        </a>
      </div>

      {/* Connection status */}
      <div className={clsx(
        'flex items-center gap-2 rounded-lg px-4 py-3 mb-4 text-sm',
        connected ? 'bg-green-50 border border-green-200 text-green-800' : 'bg-amber-50 border border-amber-200 text-amber-800'
      )}>
        {connected
          ? <><CheckCircle size={16} /> Kroger account connected</>
          : <><AlertCircle size={16} /> Not connected — <a href="/api/auth/kroger" className="underline ml-1">Connect Kroger</a></>
        }
      </div>

      {/* Add from plan */}
      {connected && (
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
          <h2 className="font-medium text-gray-900 mb-1">Add This Week's Shopping List</h2>
          <p className="text-xs text-gray-500 mb-3">
            Collects ingredients from all uncooked meals in week {weekId} (excluding pantry staples and always-stocked items), searches Kroger, and adds to your cart.
          </p>
          <button
            onClick={handleAddFromPlan}
            disabled={addingFromPlan}
            className="btn-primary text-sm flex items-center gap-2 w-full justify-center"
          >
            {addingFromPlan
              ? <><Loader2 size={14} className="animate-spin" /> Searching Kroger...</>
              : <><ShoppingCart size={14} /> Add Week {weekId} to Cart</>
            }
          </button>
          {addResult && (
            <div className={clsx(
              'mt-3 rounded-lg px-3 py-2 text-sm',
              addResult.added > 0 ? 'bg-green-50 text-green-800' : 'bg-gray-50 text-gray-600'
            )}>
              <p>{addResult.message}</p>
            </div>
          )}
        </div>
      )}

      {/* Product search */}
      {connected && (
        <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
          <h2 className="font-medium text-gray-900 mb-3">Search Kroger Products</h2>
          <div className="flex gap-2">
            <input
              className="input flex-1 text-sm"
              placeholder="e.g., chicken breast, olive oil..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            />
            <button
              onClick={handleSearch}
              disabled={searching}
              className="btn-secondary text-sm px-3 flex items-center gap-1"
            >
              {searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            </button>
          </div>
          {searchResult && (
            <div className="mt-2 text-sm">
              {searchResult.found ? (
                <div className="bg-gray-50 rounded-lg p-3 space-y-2">
                  {/* Product header: image + info */}
                  <div className="flex gap-3">
                    {searchResult.product?.image_url && (
                      <img
                        src={searchResult.product.image_url}
                        alt={searchResult.product.name}
                        className="w-16 h-16 object-contain rounded bg-white border border-gray-200 flex-shrink-0"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900 leading-tight">{searchResult.product?.name}</p>
                      {searchResult.product?.brand && (
                        <p className="text-xs text-gray-500 mt-0.5">{searchResult.product.brand}</p>
                      )}
                      {searchResult.product?.size && (
                        <p className="text-xs text-gray-400">{searchResult.product.size}</p>
                      )}
                      {searchResult.product?.price != null && (
                        <p className="text-green-700 font-semibold mt-1">${searchResult.product.price.toFixed(2)}</p>
                      )}
                    </div>
                  </div>

                  {/* Nutrition strip */}
                  {searchResult.product?.nutrition?.calories != null && (
                    <div className="bg-white rounded border border-gray-200 px-3 py-2">
                      <div className="flex items-center gap-3 text-xs text-gray-600">
                        <span className="font-semibold text-gray-900">
                          {searchResult.product.nutrition.calories} cal
                        </span>
                        {searchResult.product.nutrition.serving_size && (
                          <span className="text-gray-400">per {searchResult.product.nutrition.serving_size}</span>
                        )}
                        {searchResult.product.nutrition.protein_g != null && (
                          <span>Protein: <strong>{searchResult.product.nutrition.protein_g}g</strong></span>
                        )}
                        {searchResult.product.nutrition.carbs_g != null && (
                          <span>Carbs: <strong>{searchResult.product.nutrition.carbs_g}g</strong></span>
                        )}
                        {searchResult.product.nutrition.fat_g != null && (
                          <span>Fat: <strong>{searchResult.product.nutrition.fat_g}g</strong></span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Footer: UPC + Add to Cart */}
                  <div className="flex items-center justify-between pt-1">
                    {searchResult.product?.upc && (
                      <p className="text-xs text-gray-400 font-mono">UPC: {searchResult.product.upc}</p>
                    )}
                    <button
                      onClick={handleAddSearchResult}
                      disabled={addingToCart || !searchResult.product?.upc}
                      className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5 ml-auto"
                    >
                      {addingToCart
                        ? <><Loader2 size={12} className="animate-spin" /> Adding...</>
                        : <><Plus size={12} /> Add to Cart</>
                      }
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-gray-500">No products found for "{searchQuery}".</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Cart log */}
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-medium text-gray-900">Recently Added (last 14 days)</h2>
          {(cartItems?.length ?? 0) > 0 && (
            <button
              onClick={() => clearCart.mutate()}
              disabled={clearCart.isPending}
              className="text-xs text-gray-400 hover:text-red-500 flex items-center gap-1"
            >
              <Trash2 size={12} /> Clear log
            </button>
          )}
        </div>

        {loadingCart ? (
          <div className="flex justify-center py-6">
            <Loader2 size={18} className="animate-spin text-remy-600" />
          </div>
        ) : (cartItems?.length ?? 0) === 0 ? (
          <div className="text-center py-6 text-gray-400 text-sm">
            <ShoppingCart size={24} className="mx-auto mb-2 opacity-40" />
            No items added yet.
          </div>
        ) : (
          <div className="space-y-4">
            {Object.entries(itemsByDate)
              .sort(([a], [b]) => b.localeCompare(a))
              .map(([date, items]) => (
                <div key={date}>
                  <p className="text-xs font-medium text-gray-500 mb-1.5">{date}</p>
                  <div className="space-y-1">
                    {items.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between py-1.5 px-2 bg-gray-50 rounded-lg text-sm">
                        <div>
                          <span className="text-gray-800">{item.name}</span>
                          <span className="text-gray-400 ml-2">{item.quantity} {item.unit}</span>
                        </div>
                        <div className="text-right">
                          {item.kroger_name && item.kroger_name !== item.name && (
                            <p className="text-xs text-gray-400 truncate max-w-[140px]">{item.kroger_name}</p>
                          )}
                          {item.kroger_price != null && (
                            <p className="text-xs text-green-600">${item.kroger_price.toFixed(2)}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
          </div>
        )}
        <p className="text-xs text-gray-400 mt-3">
          Note: Items added directly in the Kroger app are not shown here.
        </p>
      </div>
    </div>
  )
}
