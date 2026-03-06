import { useState } from 'react'
import { X, RotateCcw, Loader2 } from 'lucide-react'
import { apiClient } from '../api/client'
import { useQueryClient } from '@tanstack/react-query'

interface ReplanModalProps {
  weekId: string
  day?: string
  slot?: string
  scope?: 'single' | 'day' | 'remainder' | 'full_week'
  onClose: () => void
}

const REASON_OPTIONS = [
  { value: 'schedule_changed', label: 'Schedule changed' },
  { value: 'dont_want', label: "Don't want this meal" },
  { value: 'ingredient_unavailable', label: 'Ingredient unavailable' },
  { value: 'guests_changed', label: 'Guests added/removed' },
  { value: 'other', label: 'Other' },
]

const SCOPE_LABELS: Record<string, string> = {
  single: 'this meal',
  day: 'all meals today',
  remainder: 'remainder of week',
  full_week: 'the full week',
}

export default function ReplanModal({ weekId, day, slot, scope = 'single', onClose }: ReplanModalProps) {
  const [reason, setReason] = useState('')
  const [reasonCategory, setReasonCategory] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const qc = useQueryClient()

  const scopeLabel = SCOPE_LABELS[scope] || 'meals'

  async function handleReplan() {
    setLoading(true)
    try {
      await apiClient.post('/replan/', {
        week_id: weekId,
        scope,
        day,
        meal_slot: slot,
        reason,
        reason_category: reasonCategory,
      })
      setDone(true)
      qc.invalidateQueries({ queryKey: ['mealPlan', weekId] })
      setTimeout(onClose, 1500)
    } catch (err) {
      console.error(err)
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={`Replan ${scopeLabel}`}>
      {/* Backdrop */}
      <div className="modal-backdrop" onClick={onClose} />

      {/* Modal */}
      <div className="modal-panel w-full sm:w-96 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <RotateCcw size={18} className="text-blue-600" />
            <h2 className="font-semibold text-gray-900">Replan {scopeLabel}</h2>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 rounded-lg">
            <X size={18} className="text-gray-500" />
          </button>
        </div>

        {done ? (
          <div className="text-center py-4">
            <div className="text-2xl mb-2">✓</div>
            <p className="text-gray-700 font-medium">Replan triggered!</p>
            <p className="text-gray-500 text-sm">You'll get a Slack message when it's done.</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-gray-600 mb-4">
              Why are you replanning?
            </p>

            <div className="space-y-2 mb-4">
              {REASON_OPTIONS.map(({ value, label }) => (
                <label key={value} className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="radio"
                    name="reason"
                    value={value}
                    checked={reasonCategory === value}
                    onChange={() => setReasonCategory(value)}
                    className="text-remy-600"
                  />
                  <span className="text-sm text-gray-700">{label}</span>
                </label>
              ))}
            </div>

            {reasonCategory === 'other' && (
              <textarea
                className="input mb-4 resize-none"
                rows={2}
                placeholder="What's the reason?"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}

            <div className="flex gap-3">
              <button onClick={onClose} className="btn-secondary flex-1">
                Cancel
              </button>
              <button
                onClick={handleReplan}
                disabled={loading || !reasonCategory}
                className="btn-primary flex-1 flex items-center justify-center gap-2"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
                Replan
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
