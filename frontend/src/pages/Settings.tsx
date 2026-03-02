import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '../api/client'
import { useDefaultSchedule, useUpdateDefaultSchedule, type DaySchedule } from '../api/schedule'
import { Save, Loader2, Bell, Link, User, Calendar, CheckCircle, Plus, Trash2, BarChart2, X, Pencil, Wifi } from 'lucide-react'

/** Convert an EventBridge cron expression to a human-readable schedule string.
 *  Format: cron(minute hour day-of-month month day-of-week year)
 *  e.g. cron(30 18 ? * MON-FRI *) → "Weekdays at 6:30 PM ET"
 */
function parseCronSchedule(cronExpr: string): string {
  const m = cronExpr.match(/cron\((\S+)\s+(\S+)\s+\S+\s+\S+\s+(\S+)\s+\S+\)/)
  if (!m) return cronExpr
  const [, minute, hour, dow] = m
  const h = parseInt(hour, 10)
  const min = parseInt(minute, 10)
  const ampm = h >= 12 ? 'PM' : 'AM'
  const h12 = h > 12 ? h - 12 : h === 0 ? 12 : h
  const timeStr = `${h12}:${String(min).padStart(2, '0')} ${ampm} ET`
  const dowMap: Record<string, string> = {
    'MON-FRI': 'Weekdays', 'SAT,SUN': 'Weekends',
    'MON': 'Mon', 'TUE': 'Tue', 'WED': 'Wed', 'THU': 'Thu',
    'FRI': 'Fri', 'SAT': 'Sat', 'SUN': 'Sun',
  }
  const dayStr = (dow === '?' || dow === '*') ? 'Daily' : (dowMap[dow] ?? dow)
  return `${dayStr} at ${timeStr}`
}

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
  const [scheduleServings, setScheduleServings] = useState<number | null>(null)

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
    // Also persist servings to profile if changed
    if (scheduleServings !== null) {
      await saveProfile.mutateAsync({ ...mergedProfile, servings: String(scheduleServings) } as Record<string, string>)
      setScheduleServings(null)
    }
    setScheduleForm({})
    setScheduleSaved(true)
    setTimeout(() => setScheduleSaved(false), 2000)
  }

  // ── Garmin credentials ────────────────────────────────────────────────────
  const { data: garminStatus } = useQuery({
    queryKey: ['garmin-status'],
    queryFn: async () => (await apiClient.get('/health/garmin/status')).data as {
      connected: boolean; credentials_saved: boolean; last_sync: string | null
    },
  })
  const [garminEmail, setGarminEmail] = useState('')
  const [garminPassword, setGarminPassword] = useState('')
  const [garminSaved, setGarminSaved] = useState(false)
  const [garminSaving, setGarminSaving] = useState(false)
  const [garminError, setGarminError] = useState('')
  const [garminReEnter, setGarminReEnter] = useState(false)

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
      setGarminReEnter(false)
      qc.invalidateQueries({ queryKey: ['garmin-status'] })
      setTimeout(() => setGarminSaved(false), 3000)
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
      setGarminError(msg || 'Failed to save — check that the API is reachable.')
    } finally {
      setGarminSaving(false)
    }
  }

  // ── Reminder editing ──────────────────────────────────────────────────────
  const [editingReminder, setEditingReminder] = useState<string | null>(null)
  const [editReminderForm, setEditReminderForm] = useState({ message: '', hour: '18', minute: '30', days: 'MON-FRI' })
  const updateReminder = useMutation({
    mutationFn: async ({ name, data }: { name: string; data: Record<string, unknown> }) =>
      (await apiClient.put(`/reminders/${name}`, data)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['reminders'] })
      setEditingReminder(null)
    },
  })

  function startEditReminder(r: Record<string, unknown>) {
    const cron = (r.cron_expression as string) || ''
    const m = cron.match(/cron\((\S+)\s+(\S+)\s+\S+\s+\S+\s+(\S+)\s+\S+\)/)
    setEditReminderForm({
      message: (r.message as string) || '',
      hour: m ? m[2] : '18',
      minute: m ? m[1] : '30',
      days: m ? (m[3] === '?' ? 'daily' : m[3]) : 'MON-FRI',
    })
    setEditingReminder(r.name as string)
  }

  function buildEditCron() {
    const { hour, minute, days } = editReminderForm
    const dow = days === 'daily' ? '?' : days
    const dom = days === 'daily' ? '*' : '?'
    return `cron(${minute} ${hour} ${dom} * ${dow} *)`
  }

  async function handleUpdateReminder(r: Record<string, unknown>) {
    await updateReminder.mutateAsync({
      name: r.name as string,
      data: {
        ...r,
        message: editReminderForm.message,
        cron_expression: buildEditCron(),
      },
    })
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

        <div className="flex items-center gap-3 mb-4">
          <label className="text-sm font-medium text-gray-700">Cooking for</label>
          <select
            className="input w-auto text-sm"
            value={String(scheduleServings ?? (mergedProfile.servings as number) ?? 2)}
            onChange={(e) => setScheduleServings(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6].map(n => (
              <option key={n} value={n}>{n} {n === 1 ? 'person' : 'people'}</option>
            ))}
          </select>
          <span className="text-xs text-gray-400">Used for portion sizes and leftover planning</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="text-left text-xs font-medium text-gray-500 uppercase tracking-wide pb-2 pr-4">Day</th>
                <th className="text-center text-xs font-medium text-gray-500 uppercase tracking-wide pb-2 px-2">Lunch</th>
                <th className="text-center text-xs font-medium text-gray-500 uppercase tracking-wide pb-2 px-2">Lunch #</th>
                <th className="text-center text-xs font-medium text-gray-500 uppercase tracking-wide pb-2 px-2">Dinner</th>
                <th className="text-center text-xs font-medium text-gray-500 uppercase tracking-wide pb-2 px-2">Dinner #</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {DAYS.map((day) => {
                const d = getDay(day)
                const isWeekend = day === 'saturday' || day === 'sunday'
                const globalServings = scheduleServings ?? (mergedProfile.servings as number) ?? 2
                return (
                  <tr key={day} className={isWeekend ? 'bg-amber-50/30' : ''}>
                    <td className="py-2 pr-4 font-medium text-gray-700">{DAY_LABELS[day]}</td>
                    <td className="py-2 px-2 text-center">
                      <div className="flex justify-center">
                        <ScheduleToggle
                          checked={d.home_for_lunch}
                          onChange={(v) => setDayField(day, 'home_for_lunch', v)}
                        />
                      </div>
                    </td>
                    <td className="py-2 px-2 text-center">
                      {d.home_for_lunch ? (
                        <select
                          className="input w-14 text-xs text-center py-1 px-1"
                          value={d.lunch_servings ?? globalServings}
                          onChange={(e) => setDayField(day, 'lunch_servings', Number(e.target.value))}
                        >
                          {[1, 2, 3, 4, 5, 6].map(n => (
                            <option key={n} value={n}>{n}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <div className="flex justify-center">
                        <ScheduleToggle
                          checked={d.home_for_dinner}
                          onChange={(v) => setDayField(day, 'home_for_dinner', v)}
                        />
                      </div>
                    </td>
                    <td className="py-2 px-2 text-center">
                      {d.home_for_dinner ? (
                        <select
                          className="input w-14 text-xs text-center py-1 px-1"
                          value={d.dinner_servings ?? globalServings}
                          onChange={(e) => setDayField(day, 'dinner_servings', Number(e.target.value))}
                        >
                          {[1, 2, 3, 4, 5, 6].map(n => (
                            <option key={n} value={n}>{n}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-400 mt-2">
          # = servings to cook for that meal. Defaults to the global "Cooking for" number above.
          Set higher for nights with guests (e.g. Friday dinner = 4).
        </p>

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
        <div className="flex items-center gap-2 mb-2">
          <Link size={16} className="text-gray-600" />
          <h2 className="font-semibold text-gray-800">Garmin Connect</h2>
          {garminStatus?.connected && (
            <span className="flex items-center gap-1 text-xs text-green-600 font-medium ml-auto">
              <Wifi size={12} /> Syncing
            </span>
          )}
        </div>
        <p className="text-xs text-gray-500 mb-3">
          Enables automatic calorie adjustment based on daily Garmin activity data.
        </p>

        {garminStatus?.credentials_saved && !garminReEnter ? (
          /* ── Connected state — credentials are saved ── */
          <div>
            <div className="flex items-center gap-2 mb-3 px-3 py-2 bg-green-50 border border-green-200 rounded-lg">
              <CheckCircle size={15} className="text-green-600 shrink-0" />
              <div>
                <p className="text-sm font-medium text-green-800">Credentials saved</p>
                {garminStatus.last_sync && (
                  <p className="text-xs text-green-600">
                    Last sync: {new Date(garminStatus.last_sync).toLocaleString()}
                  </p>
                )}
              </div>
            </div>
            <button
              onClick={() => { setGarminReEnter(true); setGarminEmail(''); setGarminPassword('') }}
              className="btn-secondary text-sm"
            >
              Re-enter credentials
            </button>
          </div>
        ) : (
          /* ── Entry form ── */
          <div>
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
            <div className="flex gap-2 mt-3">
              <button
                onClick={saveGarminCreds}
                disabled={!garminEmail || !garminPassword || garminSaving}
                className="btn-primary text-sm flex items-center gap-2"
              >
                {garminSaved ? (
                  <><CheckCircle size={14} /> Saved!</>
                ) : garminSaving ? (
                  <><Loader2 size={14} className="animate-spin" /> Saving...</>
                ) : (
                  <><Save size={14} /> Save Garmin Credentials</>
                )}
              </button>
              {garminReEnter && (
                <button onClick={() => setGarminReEnter(false)} className="btn-ghost text-sm">
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}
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
            <div key={r.name as string}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800 truncate">{r.name as string}</p>
                  <p className="text-xs text-gray-500 mt-0.5 truncate">{r.message as string}</p>
                  {(r.cron_expression as string) && (
                    <p className="text-xs text-gray-400 mt-0.5">
                      🕐 {parseCronSchedule(r.cron_expression as string)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => editingReminder === (r.name as string) ? setEditingReminder(null) : startEditReminder(r)}
                    title="Edit reminder"
                    className={`transition-colors ${editingReminder === r.name ? 'text-amber-500' : 'text-gray-300 hover:text-amber-400'}`}
                  >
                    <Pencil size={13} />
                  </button>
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

              {/* Inline edit form */}
              {editingReminder === (r.name as string) && (
                <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
                  <input
                    className="input text-sm"
                    placeholder="Message"
                    value={editReminderForm.message}
                    onChange={e => setEditReminderForm(f => ({ ...f, message: e.target.value }))}
                  />
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="text-xs text-gray-500 mb-1 block">Time (ET)</label>
                      <div className="flex gap-1">
                        <select className="input text-sm flex-1" value={editReminderForm.hour}
                          onChange={e => setEditReminderForm(f => ({ ...f, hour: e.target.value }))}>
                          {Array.from({ length: 24 }, (_, i) => (
                            <option key={i} value={String(i).padStart(2, '0')}>
                              {String(i).padStart(2, '0')}:00
                            </option>
                          ))}
                        </select>
                        <select className="input text-sm w-20" value={editReminderForm.minute}
                          onChange={e => setEditReminderForm(f => ({ ...f, minute: e.target.value }))}>
                          {['00','15','30','45'].map(m => <option key={m} value={m}>:{m}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="flex-1">
                      <label className="text-xs text-gray-500 mb-1 block">Days</label>
                      <select className="input text-sm" value={editReminderForm.days}
                        onChange={e => setEditReminderForm(f => ({ ...f, days: e.target.value }))}>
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
                  <p className="text-xs text-gray-400">New schedule: <strong>{parseCronSchedule(buildEditCron())}</strong></p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleUpdateReminder(r)}
                      disabled={updateReminder.isPending}
                      className="btn-primary text-xs flex items-center gap-1"
                    >
                      {updateReminder.isPending ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle size={12} />}
                      Save
                    </button>
                    <button onClick={() => setEditingReminder(null)} className="btn-ghost text-xs">Cancel</button>
                  </div>
                </div>
              )}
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
