import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../api/client'
import { useState } from 'react'
import { Save, Loader2 } from 'lucide-react'

const CUISINES = ['italian', 'asian', 'mexican', 'mediterranean', 'american', 'middle_eastern']
const PROTEINS = ['chicken', 'beef', 'pork', 'fish', 'plant_based']

function SliderField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-gray-700 w-32 capitalize">{label.replace('_', ' ')}</span>
      <input
        type="range" min={1} max={5} step={1}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value))}
        className="flex-1 accent-remy-600"
      />
      <span className="text-sm font-medium text-gray-700 w-4">{value}</span>
    </div>
  )
}

export default function Preferences() {
  const qc = useQueryClient()
  const { data: prefs, isLoading } = useQuery({
    queryKey: ['preferences'],
    queryFn: async () => (await apiClient.get('/preferences/')).data,
  })
  const savePrefs = useMutation({
    mutationFn: async (data: unknown) => (await apiClient.put('/preferences/', data)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['preferences'] }),
  })

  const [form, setForm] = useState<Record<string, unknown>>({})
  const merged: Record<string, unknown> = { ...(prefs || {}), ...form }

  function setCuisine(key: string, val: number) {
    setForm(f => ({ ...f, cuisine: { ...(merged.cuisine as Record<string, number> || {}), [key]: val } }))
  }

  function setProtein(key: string, val: number) {
    setForm(f => ({ ...f, protein: { ...(merged.protein as Record<string, number> || {}), [key]: val } }))
  }

  if (isLoading) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-remy-600" /></div>

  const cuisine = (merged.cuisine as Record<string, number>) || {}
  const protein = (merged.protein as Record<string, number>) || {}

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <h1 className="text-xl font-bold text-gray-900 mb-6">Preferences</h1>

      <div className="card mb-4">
        <h2 className="font-semibold text-gray-800 mb-4">Cuisine Preferences</h2>
        <div className="space-y-3">
          {CUISINES.map(c => (
            <SliderField key={c} label={c} value={cuisine[c] || 3}
              onChange={(v) => setCuisine(c, v)} />
          ))}
        </div>
      </div>

      <div className="card mb-4">
        <h2 className="font-semibold text-gray-800 mb-4">Protein Preferences</h2>
        <div className="space-y-3">
          {PROTEINS.map(p => (
            <SliderField key={p} label={p} value={protein[p] || 3}
              onChange={(v) => setProtein(p, v)} />
          ))}
        </div>
      </div>

      <div className="card mb-4">
        <h2 className="font-semibold text-gray-800 mb-4">Other Preferences</h2>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Spice Tolerance</label>
          <select className="input w-48" value={(merged.spice_tolerance as string) || 'medium'}
            onChange={(e) => setForm(f => ({ ...f, spice_tolerance: e.target.value }))}>
            <option value="mild">Mild</option>
            <option value="medium">Medium</option>
            <option value="hot">Hot</option>
          </select>
        </div>
      </div>

      <button
        onClick={() => savePrefs.mutate(merged)}
        disabled={savePrefs.isPending}
        className="btn-primary flex items-center gap-2"
      >
        {savePrefs.isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
        Save Preferences
      </button>
    </div>
  )
}
