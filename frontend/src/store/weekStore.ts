import { create } from 'zustand'
import { addWeeks, subWeeks } from 'date-fns'
import { currentWeekId } from '../api/meals'

interface WeekState {
  currentDate: Date
  weekId: string
  nextWeek: () => void
  prevWeek: () => void
  goToToday: () => void
}

export const useWeekStore = create<WeekState>((set) => ({
  currentDate: new Date(),
  weekId: currentWeekId(),
  nextWeek: () =>
    set((s) => {
      const d = addWeeks(s.currentDate, 1)
      return { currentDate: d, weekId: currentWeekId(d) }
    }),
  prevWeek: () =>
    set((s) => {
      const d = subWeeks(s.currentDate, 1)
      return { currentDate: d, weekId: currentWeekId(d) }
    }),
  goToToday: () => {
    const d = new Date()
    set({ currentDate: d, weekId: currentWeekId(d) })
  },
}))
