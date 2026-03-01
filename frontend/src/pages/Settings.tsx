import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../api/client'
import { useDefaultSchedule, useUpdateDefaultSchedule, type DaySchedule } from '../api/schedule'
import { Save, Loader2, Bell, Link, User, Calendar, CheckCircle, Plus, Trash2, BarChart2, X } from 'lucide-react'

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const DAY_LABELS: Record<string, string> = {
  monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu',
  friday: 'Fri', saturday: 'Sat', sunday: 'Sun',
}

// ── Default schedule toggle component ─────────────────────────────────────

function ScheduleToggle({
  checked,
  onChange,
}: {
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="relative inline-flex items-center cursor-pointer">
      <input
        type="checkbox"
        className="sr-only peer"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer
                     peer-checked:after:translate-x-full peer-checked:after:border-white
                     after:content-[''] after:absolute after:top-[2px] after:left-[2px]
                     after:bg-white after:border-gray-300 after:border after:rounded-full
                     after:h-4 after:w-4 after:transition-all peer-checked:bg-remy-600" />
    </label>
  )
}

export default function Settings() {
  const qc = useQueryClient()

  // ── Reminders ────────────────────────────────────────────────────────────
  const { data: reminders, isLoading: remindersLoading } = useQuery({
    queryKey: ['reminders'],
    queryFn: async () => (await apiClient.get('/reminders/')).data.reminders,
  })
  const toggleReminder = useMutation({
    mutationFn: async (name: string) => (await apiClient.patch(`/reminders/${name}/toggle`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reminders'] }),
  })
  const createReminder = useMutation({
    mutationFn: async (data: { name: string; message: string; cron_expression: string }) =>
      (await apiClient.post('/reminders/', { ...data, enabled: true })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reminders'] }),
  })
  const deleteReminder = useMutation({
    mutationFn: async (name: string) => (await apiClient.delete(`/reminders/${name}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reminders'] }),
  })

  const [showReminderForm, setShowReminderForm] = useState(false)
  const [reminderForm, setReminderForm] = useState({ name: '', message: '', hour: '18', minute: '30', days: 'MON-FRI' })

  function buildCron() {
    const { hour, minute, days } = reminderForm
    const dow = days === 'daily' ? '?' : days
    const dom = days === 'daily' ? '*' : '?'
    return `cron(${minute} ${hour} ${dom} * ${dow} *)`
  }

  async function handleCreateReminder() {
    if (!reminderForm.name || !reminderForm.message) return
    await createReminder.mutateAsync({ name: reminderForm.name, message: reminderForm.message, cron_expression: buildCron() })
    setReminderForm({ name: '', message: '', hour: '18', minute: '30', days: 'MON-FRI' })
    setShowReminderForm(false)
  }

  // ── Nutrition summary ─────────────────────────────────────────────────────
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [summarySent, setSummarySent] = useState(false)

  async function sendNutritionSummary() {
    setSummaryLoading(true)
    try {
      await apiClient.post('/health/nutrition-summary')
      setSummarySent(true)
      setTimeout(() => setSummarySent(false), 3000)
    } finally {
      setSummaryLoading(false)
    }
  }

  // ── User profile ──────────────────────────────────────────────────────────
  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ['profile'],
    queryFn: async () => (await apiClient.get('/profile/')).data,
  })
  const saveProfile = useMutation({
    mutationFn: async (data: Record<string, string>) =>
      (await apiClient.put('/profile/', data)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profile'] }),
  })
  const [profileForm, setProfileForm] = useState<Record<string, string>>({})
  const [profileSaved, setProfileSaved] = useState(false)
  const mergedProfile: Record<string, unknown> = { ...(profile || {}), ...profileForm }

  async function handleSaveProfile() {
    await saveProfile.mutateAsync(mergedProfile as Record<string, string>)
    setProfileSaved(true)
    setProfileForm({})
    setTimeout(() => setProfileSaved(false), 2000)
  }

  // ── Default weekly schedule ───────────────────────────────────────────────
  const { data: defaultSchedule } = useDefaultSchedule()
  const updateDefaultSchedule = useUpdateDefaultSchedule()
  const [scheduleForm, setScheduleForm] = useState<Record<string, Partial<DaySchedule>>>({})
  const [scheduleSaved, setScheduleSaved] = useState(false)

  function getDay(day: string): DaySchedule {
    const isWeekend = day === 'saturday' || day === 'sunday'
    const base: DaySchedule = defaultSchedule?.[day] || {
      home_for_lunch: isWeekend,
      home_for_dinner: true,
      lunch_guest_count: 0,
      dinner_guest_count: 0,
    }
    return { ...base, ...(scheduleForm[day] || {}) }
  }

  function setDayField(day: string, field: keyof DaySchedule, value: boolean | number) {
    setScheduleForm(prev => ({
      ...prev,
      [day]: { ...(prev[day] || {}), [field]: value },
    }))
  }

  async function handleSaveSchedule() {
    const days: Record<string, DaySchedule> = {}
    for (const day of DAYS) {
      days[day] = getDay(day)
    }
    await updateDefaultSchedule.mutateAsync(days)
    setScheduleForm({})
    setScheduleSaved(true)
    setTimeout(() => setScheduleSaved(false), 2000)
  }

  // ── Garmin credentials ────────────────────────────────────────────────────
  const [garminEmail, setGarminEmail] = useState('')
  const [garminPassword, setGarminPassword] = useState('')
  const [garminSaved, setGarminSaved] = useState(false)
  const [garminSaving, setGarminSaving] = useState(false)
  const [garminError, setGarminError] = useState('')

  async function saveGarminCreds() {
    setGarminSaving(true)
    setGarminError('')
    try {
      await apiClient.post('/health/garmin/credentials', {
        email: garminEmail,
        password: garminPassword,
      })
      setGarminSaved(true)
      setGarminPassword('')
      setTimeout(() => setGarminSaved(false), 3000)
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      setGarminError(msg || 'Failed to save — check that the API is reachable.')
    } finally {
      setGarminSaving(false)
    }
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <h1 className="text-xl font-bold text-gray-900 mb-6">Settings</h1>

      {/* ── User Profile ─────────────────────────────────────────────────── */}
      <div className="card mb-4">
        <div className="flex items-center gap-2 mb-4">
          <User size={16} className="text-gray-600" />
          <h2 className="font-semibold text-gray-800">Profile</h2>
        </div>

        {profileLoading ? (
          <Loader2 size={16} className="animate-spin text-remy-600" />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Name</label>
                <input
                  className="input"
                  value={(mergedProfile.name as string) || ''}
                  onChange={(e) => setProfileForm(f => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Timezone</label>
                <select
                  className="input"
                  value={(mergedProfile.timezone as string) || 'America/New_York'}
                  onChange={(e) => setProfileForm(f => ({ ...f, timezone: e.target.value }))}
                >
                  <option value="America/New_York">Eastern (ET)</option>
                  <option value="America/Chicago">Central (CT)</option>
                  <option value="America/Denver">Mountain (MT)</option>
                  <option value="America/Los_Angeles">Pacific (PT)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Email</label>
              <input
                type="email"
                className="input"
                value={(mergedProfile.email as string) || ''}
                onChange={(e) => setProfileForm(f => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">People to cook for</label>
              <select
                className="input"
                value={String((mergedProfile.servings as number) || 2)}
                onChange={(e) => setProfileForm(f => ({ ...f, servings: e.target.value }))}
              >
                {[1, 2, 3, 4, 5, 6].map(n => (
                  <option key={n} value={n}>{n} {n === 1 ? 'person' : 'people'}</option>
                ))}
              </select>
            </div>
            <button
              onClick={handleSaveProfile}
              disabled={saveProfile.isPending}
              className="btn-primary text-sm flex items-center gap-2"
            >
              {profileSaved ? (
                <><CheckCircle size={14} /> Saved!</>
              ) : saveProfile.isPending ? (
                <><Loader2 size={14} className="animate-spin" /> Saving...</>
              ) : (
                <><Save size={14} /> Save Profile</>
              )}
            </button>
          </div>
        )}
      </div>

      {/* ── Default Weekly Schedule ────────────────────────────────────────── */}
      <div className="card mb-4">
        <div className="flex items-center gap-2 mb-1">
          <Calendar size={16} className="text-gray-600" />
          <h2 className="font-semibold text-gray-800">Default Weekly Schedule</h2>
        </div>
        <p className="text-xs text-gray-500 mb-4">
          Which meals to plan each day. Applied automatically to new weeks.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wide pb-2 pr-4">Day</th>
                <th className="text-center text-xs font-medium text-gray-500 uppercase tracking-wide pb-2 px-3">Lunch</th>
                <th className="text-center text-xs font-medium text-gray-500 uppercase tracking-wide pb-2 px-3">Dinner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {DAYS.map((day) => {
                const d = getDay(day)
                const isWeekend = day === 'saturday' || day === 'sunday'
                return (
                  <tr key={day} className={isWeekend ? 'bg-amber-50/30' : ''}>
                    <td className="py-2 pr-4 font-medium text-gray-700">{DAY_LABELS[day]}</td>
                    <td className="py-2 px-3 text-center">
                      <div className="flex justify-center">
                        <ScheduleToggle
                          checked={d.home_for_lunch}
                          onChange={(v) => setDayField(day, 'home_for_lunch', v)}
                        />
                      </div>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <div className="flex justify-center">
                        <ScheduleToggle
                          checked={d.home_for_dinner}
                          onChange={(v) => setDayField(day, 'home_for_dinner', v)}
                        />
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <button
          onClick={handleSaveSchedule}
          disabled={updateDefaultSchedule.isPending}
          className="btn-primary text-sm flex items-center gap-2 mt-4"
        >
          {scheduleSaved ? (
            <><CheckCircle size={14} /> Saved!</>
          ) : updateDefaultSchedule.isPending ? (
            <><Loader2 size={14} className="animate-spin" /> Saving...</>
          ) : (
            <><Save size={14} /> Save Schedule</>
          )}
        </button>
      </div>

      {/* ── Garmin Connect ────────────────────────────────────────────────── */}
      <div className="card mb-4">
        <div className="flex items-center gap-2 mb-4">
          <Link size={16} className="text-gray-600" />
          <h2 className="font-semibold text-gray-800">Garmin Connect</h2>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          Enables automatic calorie adjustment based on daily Garmin activity data.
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
        {garminError && (
          <p className="text-xs text-red-500 mt-2">{garminError}</p>
        )}
        <button
          onClick={saveGarminCreds}
          disabled={!garminEmail || !garminPassword || garminSaving}
          className="btn-primary mt-3 text-sm flex items-center gap-2"
        >
          {garminSaved ? (
            <><CheckCircle size={14} /> Saved!</>
          ) : garminSaving ? (
            <><Loader2 size={14} className="animate-spin" /> Saving...</>
          ) : (
            <><Save size={14} /> Save Garmin Credentials</>
          )}
        </button>
      </div>

      {/* ── Reminders ─────────────────────────────────────────────────────── */}
      <div className="card mb-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Bell size={16} className="text-gray-600" />
            <h2 className="font-semibold text-gray-800">Reminders</h2>
          </div>
          <button
            onClick={() => setShowReminderForm(v => !v)}
            className="btn-ghost text-xs flex items-center gap-1"
          >
            {showReminderForm ? <X size={12} /> : <Plus size={12} />}
            {showReminderForm ? 'Cancel' : 'Add'}
          </button>
        </div>

        {showReminderForm && (
          <div className="mb-4 p-3 bg-gray-50 rounded-lg space-y-2 border border-gray-200">
            <input
              className="input text-sm"
              placeholder="Name (e.g. dinner-reminder)"
              value={reminderForm.name}
              onChange={(e) => setReminderForm(f => ({ ...f, name: e.target.value }))}
            />
            <input
              className="input text-sm"
              placeholder="Message (sent via Slack)"
              value={reminderForm.message}
              onChange={(e) => setReminderForm(f => ({ ...f, message: e.target.value }))}
            />
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="text-xs text-gray-500 mb-1 block">Time (ET)</label>
                <div className="flex gap-1">
                  <select className="input text-sm flex-1" value={reminderForm.hour}
                    onChange={(e) => setReminderForm(f => ({ ...f, hour: e.target.value }))}>
                    {Array.from({ length: 24 }, (_, i) => (
                      <option key={i} value={String(i).padStart(2, '0')}>
                        {String(i).padStart(2, '0')}:00
                      </option>
                    ))}
                  </select>
                  <select className="input text-sm w-20" value={reminderForm.minute}
                    onChange={(e) => setReminderForm(f => ({ ...f, minute: e.target.value }))}>
                    {['00','15','30','45'].map(m => <option key={m} value={m}>:{m}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex-1">
                <label className="text-xs text-gray-500 mb-1 block">Days</label>
                <select className="input text-sm" value={reminderForm.days}
                  onChange={(e) => setReminderForm(f => ({ ...f, days: e.target.value }))}>
                  <option value="daily">Every day</option>
                  <option value="MON-FRI">Weekdays</option>
                  <option value="SAT,SUN">Weekends</option>
                  <option value="MON">Monday</option>
                  <option value="TUE">Tuesday</option>
                  <option value="WED">Wednesday</option>
                  <option value="THU">Thursday</option>
                  <option value="FRI">Friday</option>
                  <option value="SAT">Saturday</option>
                  <option value="SUN">Sunday</option>
                </select>
              </div>
            </div>
            <p className="text-xs text-gray-400">Cron: <code>{buildCron()}</code></p>
            <button
              onClick={handleCreateReminder}
              disabled={!reminderForm.name || !reminderForm.message || createReminder.isPending}
              className="btn-primary text-sm w-full flex items-center justify-center gap-1.5"
            >
              {createReminder.isPending ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              Add Reminder
            </button>
          </div>
        )}

        {remindersLoading && <Loader2 size={16} className="animate-spin text-remy-600" />}

        {!remindersLoading && ((reminders as unknown[] || []).length === 0) && !showReminderForm && (
          <p className="text-sm text-gray-500">No reminders configured. Click Add to create one.</p>
        )}

        <div className="space-y-3">
          {((reminders as Record<string, unknown>[]) || []).map((r) => (
            <div key={r.name as string} className="flex items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-800 truncate">{r.name as string}</p>
                <p className="text-xs text-gray-400 mt-0.5 truncate">{r.message as string}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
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
                <button
                  onClick={() => deleteReminder.mutate(r.name as string)}
                  className="text-gray-300 hover:text-red-400 transition-colors"
                  title="Delete reminder"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Nutrition Summary ──────────────────────────────────────────────── */}
      <div className="card">
        <div className="flex items-center gap-2 mb-3">
          <BarChart2 size={16} className="text-gray-600" />
          <h2 className="font-semibold text-gray-800">Weekly Nutrition Summary</h2>
        </div>
        <p className="text-xs text-gray-500 mb-3">
          Send a summary of this week's calories and protein to Slack.
        </p>
        <button
          onClick={sendNutritionSummary}
          disabled={summaryLoading}
          className="btn-secondary text-sm flex items-center gap-2"
        >
          {summarySent ? (
            <><CheckCircle size={14} className="text-green-600" /> Sent to Slack!</>
          ) : summaryLoading ? (
            <><Loader2 size={14} className="animate-spin" /> Sending...</>
          ) : (
            <><BarChart2 size={14} /> Send to Slack</>
          )}
        </button>
      </div>
    </div>
  )
}
