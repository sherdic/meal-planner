import clsx from 'clsx'

interface NutritionBarProps {
  label: string
  current: number
  target: number
  unit?: string
  color?: 'green' | 'blue' | 'orange'
}

export default function NutritionBar({
  label, current, target, unit = '', color = 'green',
}: NutritionBarProps) {
  const pct = Math.min(100, Math.round((current / target) * 100))
  const over = current > target

  const barColor = {
    green: over ? 'bg-orange-400' : 'bg-remy-500',
    blue: over ? 'bg-orange-400' : 'bg-blue-500',
    orange: 'bg-orange-400',
  }[color]

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs font-medium text-gray-600">
        <span>{label}</span>
        <span className={clsx('tabular-nums', over && 'text-orange-600')}>
          {Math.round(current)}{unit} / {target}{unit}
        </span>
      </div>
      <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden" role="progressbar" aria-valuenow={Math.round(current)} aria-valuemax={target} aria-label={`${label}: ${Math.round(current)} of ${target}${unit}`}>
        <div
          className={clsx('h-2 rounded-full transition-all duration-500 ease-out', barColor)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
