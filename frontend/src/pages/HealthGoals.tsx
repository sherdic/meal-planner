import { useState, useEffect } from 'react'
import { Loader2, Save, RefreshCw, CheckCircle } from 'lucide-react'
import { useHealthGoals, useUpdateHealthGoals, useWeightHistory, useLogWeight, useGarminStatus, useTriggerGarminSync } from '../api/health'
import { format } from 'date-fns'

export default function HealthGoals() {
  const { data: goals, isLoading } = useHealthGoals()
  const updateGoals = useUpdateHealthGoals()
  const { data: weights } = useWeightHistory(30)
  const logWeight = useLogWeight()
  const { data: garminStatus } = useGarminStatus()
  const syncGarmin = useTriggerGarminSync()

  const [form, setForm] = useState<Record<string, number | string>>({})
  const [weightEntry, setWeightEntry] = useState('')
  const [saved, setSaved] = useState(false)

  const fields = goals || {}
  const merged = { ...fields, ...form }

  // Auto-populate current_weight_lbs from the most recent logged weight
  useEffect(() => {
    const wArr = (weights as Record<string, unknown>[] | undefined)
    if (!wArr || wArr.length === 0) return
    const latest = wArr[wArr.length - 1]
    if (latest?.weight_lbs) {
      setForm((f) => ({ ...f, current_weight_lbs: latest.weight_lbs as number }))
    }
  }, [weights])

  // Derived: protein per kg of body weight
  const currentWeightLbs = (merged.current_weight_lbs as number) || 0
  const currentWeightKg = currentWeightLbs * 0.453592
  const proteinMinGPerKg = currentWeightKg > 0
    ? ((merged.protein_min_g as number) || 0) / currentWeightKg
    : null
  const proteinMaxGPerKg = currentWeightKg > 0
    ? ((merged.protein_max_g as number) || 0) / currentWeightKg
    : null

  function handleChange(key: string, val: string | number) {
    setForm((f) => ({ ...f, [key]: val }))
  }

  async function handleSave() {
    await updateGoals.mutateAsync({ ...fields, ...form })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  async function handleLogWeight() {
    if (!weightEntry) return
    await logWeight.mutateAsync({ weight_lbs: parseFloat(weightEntry) })
    setWeightEntry('')
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 size={24} className="animate-spin text-remy-600" />
      </div>
    )
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <h1 className="text-xl font-bold text-gray-900 mb-6">Health Goals</h1>

      {/* Goals form */}
      <div className="card mb-6">
        <h2 className="font-semibold text-gray-800 mb-4">Nutrition Targets</h2>
        {/* Goal type */}
        <div className="mb-4">
          <label className="block text-xs font-medium text-gray-600 mb-1">Primary Goal</label>
          <select
            className="input"
            value={(merged.goal_type as string) || 'lose_weight'}
            onChange={(e) => handleChange('goal_type', e.target.value)}
          >
            <option value="lose_weight">Lose Weight — calorie deficit, high protein</option>
            <option value="maintain">Maintain — balanced macros at TDEE</option>
            <option value="build_muscle">Build Muscle — calorie surplus, very high protein</option>
          </select>
        </div>

        {/* Use all perishables */}
        <div className="flex items-center justify-between mb-4 p-3 bg-amber-50 rounded-lg border border-amber-100">
          <div>
            <p className="text-sm font-medium text-gray-800">Use All Perishables</p>
            <p className="text-xs text-gray-500 mt-0.5">Prioritize meals that use expiring inventory items</p>
          </div>
          <label className="relative inline-flex items-center cursor-pointer ml-4">
            <input
              type="checkbox"
              className="sr-only peer"
              checked={(merged.use_all_perishables as boolean) || false}
              onChange={(e) => handleChange('use_all_perishables', e.target.checked as unknown as number)}
            />
            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer
                           peer-checked:after:translate-x-full peer-checked:after:border-white
                           after:content-[''] after:absolute after:top-[2px] after:left-[2px]
                           after:bg-white after:border-gray-300 after:border after:rounded-full
                           after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-4">
          {[
            { key: 'current_weight_lbs', label: 'Current Weight (lbs)', type: 'number' },
            { key: 'goal_weight_lbs', label: 'Goal Weight (lbs)', type: 'number' },
            { key: 'daily_calorie_target', label: 'Daily Calorie Target', type: 'number' },
            { key: 'calorie_deficit_target', label: 'Deficit (cal/day)', type: 'number' },
            { key: 'tdee', label: 'TDEE (cal)', type: 'number' },
          ].map(({ key, label, type }) => (
            <div key={key}>
              <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
              <input
                type={type}
                className="input"
                value={merged[key] as string || ''}
                onChange={(e) => handleChange(key, type === 'number' ? parseFloat(e.target.value) : e.target.value)}
              />
            </div>
          ))}
          {/* Protein fields with g/kg display */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Protein Min (g)</label>
            <input
              type="number"
              className="input"
              value={(merged.protein_min_g as string) || ''}
              onChange={(e) => handleChange('protein_min_g', parseFloat(e.target.value))}
            />
            {proteinMinGPerKg !== null && (
              <p className="text-xs text-gray-400 mt-0.5">{proteinMinGPerKg.toFixed(1)} g/kg body weight</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Protein Max (g)</label>
            <input
              type="number"
              className="input"
              value={(merged.protein_max_g as string) || ''}
              onChange={(e) => handleChange('protein_max_g', parseFloat(e.target.value))}
            />
            {proteinMaxGPerKg !== null && (
              <p className="text-xs text-gray-400 mt-0.5">{proteinMaxGPerKg.toFixed(1)} g/kg body weight</p>
            )}
          </div>
        </div>

        <button
          onClick={handleSave}
          disabled={updateGoals.isPending}
          className="btn-primary mt-4 flex items-center gap-2"
        >
          {saved ? (
            <><CheckCircle size={16} /> Saved!</>
          ) : updateGoals.isPending ? (
            <><Loader2 size={16} className="animate-spin" /> Saving...</>
          ) : (
            <><Save size={16} /> Save Goals</>
          )}
        </button>
      </div>

      {/* Weight log */}
      <div className="card mb-6">
        <h2 className="font-semibold text-gray-800 mb-4">Log Weight</h2>
        <div className="flex gap-3">
          <input
            type="number"
            step="0.1"
            placeholder="e.g., 174.5"
            className="input flex-1"
            value={weightEntry}
            onChange={(e) => setWeightEntry(e.target.value)}
          />
          <button
            onClick={handleLogWeight}
            disabled={logWeight.isPending || !weightEntry}
            className="btn-primary"
          >
            Log
          </button>
        </div>

        {/* Weight history */}
        {weights && (weights as unknown[]).length > 0 && (
          <div className="mt-4">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
              Last 30 Days
            </h3>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {(weights as Record<string, unknown>[]).slice(-10).reverse().map((w) => (
                <div key={w.date as string} className="flex justify-between text-sm py-1 border-b border-gray-50">
                  <span className="text-gray-500">{format(new Date(w.date as string), 'MMM d')}</span>
                  <span className="font-medium">{w.weight_lbs as number} lbs</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Garmin connection */}
      <div className="card">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-gray-800">Garmin Connect</h2>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
            garminStatus?.connected ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
          }`}>
            {garminStatus?.connected ? 'Connected' : 'Not connected'}
          </span>
        </div>
        {garminStatus?.last_sync && (
          <p className="text-xs text-gray-500 mb-3">
            Last sync: {format(new Date(garminStatus.last_sync), 'MMM d, h:mm a')}
          </p>
        )}
        <p className="text-xs text-gray-500 mb-3">
          Configure Garmin credentials in Settings → Garmin Connect to enable automatic calorie sync.
        </p>
        <button
          onClick={() => syncGarmin.mutate()}
          disabled={syncGarmin.isPending}
          className="btn-secondary text-sm flex items-center gap-2"
        >
          {syncGarmin.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Sync Now
        </button>
      </div>
    </div>
  )
}
