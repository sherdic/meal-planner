import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../api/client'
import { Save, Loader2, Bell, User, Link } from 'lucide-react'

export default function Settings() {
  const qc = useQueryClient()
  const { data: reminders, isLoading } = useQuery({
    queryKey: ['reminders'],
    queryFn: async () => (await apiClient.get('/reminders/')).data.reminders,
  })

  const toggleReminder = useMutation({
    mutationFn: async (name: string) => (await apiClient.patch(`/reminders/${name}/toggle`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reminders'] }),
  })

  const [garminEmail, setGarminEmail] = useState('')
  const [garminPassword, setGarminPassword] = useState('')
  const [garminSaved, setGarminSaved] = useState(false)

  async function saveGarminCreds() {
    await apiClient.post('/health/garmin/credentials', {
      email: garminEmail,
      password: garminPassword,
    })
    setGarminSaved(true)
    setGarminPassword('')
    setTimeout(() => setGarminSaved(false), 2000)
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <h1 className="text-xl font-bold text-gray-900 mb-6">Settings</h1>

      {/* Garmin Connect */}
      <div className="card mb-4">
        <div className="flex items-center gap-2 mb-4">
          <Link size={16} className="text-gray-600" />
          <h2 className="font-semibold text-gray-800">Garmin Connect</h2>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          Connect your Garmin account for automatic calorie adjustment based on daily activity.
        </p>
        <div className="space-y-2">
          <input
            className="input"
            type="email"
            placeholder="Garmin email"
            value={garminEmail}
            onChange={(e) => setGarminEmail(e.target.value)}
          />
          <input
            className="input"
            type="password"
            placeholder="Garmin password"
            value={garminPassword}
            onChange={(e) => setGarminPassword(e.target.value)}
          />
        </div>
        <button
          onClick={saveGarminCreds}
          disabled={!garminEmail || !garminPassword}
          className="btn-primary mt-3 text-sm flex items-center gap-2"
        >
          {garminSaved ? '✓ Saved!' : <><Save size={14} /> Save Garmin Credentials</>}
        </button>
      </div>

      {/* Reminders */}
      <div className="card">
        <div className="flex items-center gap-2 mb-4">
          <Bell size={16} className="text-gray-600" />
          <h2 className="font-semibold text-gray-800">Reminders</h2>
        </div>

        {isLoading && <Loader2 size={16} className="animate-spin text-remy-600" />}

        {!isLoading && (reminders as unknown[] || []).length === 0 && (
          <p className="text-sm text-gray-500">No reminders configured.</p>
        )}

        <div className="space-y-3">
          {((reminders as Record<string, unknown>[]) || []).map((r) => (
            <div key={r.name as string} className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-800">{r.name as string}</p>
                <p className="text-xs text-gray-400">{r.cron_expression as string}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={(r.enabled as boolean) || false}
                  onChange={() => toggleReminder.mutate(r.name as string)}
                />
                <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer
                               peer-checked:after:translate-x-full peer-checked:after:border-white
                               after:content-[''] after:absolute after:top-[2px] after:left-[2px]
                               after:bg-white after:border-gray-300 after:border after:rounded-full
                               after:h-4 after:w-4 after:transition-all peer-checked:bg-remy-600" />
              </label>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
