import clsx from 'clsx'

interface SkeletonProps {
  className?: string
}

export function Skeleton({ className }: SkeletonProps) {
  return <div className={clsx('skeleton', className)} />
}

/** Full-page skeleton shown during route lazy-loading */
export function PageSkeleton() {
  return (
    <div className="p-4 max-w-4xl mx-auto animate-fade-in" role="status" aria-label="Loading page">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <Skeleton className="h-6 w-40 mb-2" />
          <Skeleton className="h-4 w-56" />
        </div>
        <Skeleton className="h-9 w-24 rounded-lg" />
      </div>

      {/* Cards grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
      <span className="sr-only">Loading...</span>
    </div>
  )
}

/** Calendar-specific skeleton */
export function CalendarSkeleton() {
  return (
    <div className="p-4 max-w-6xl mx-auto animate-fade-in" role="status" aria-label="Loading calendar">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <Skeleton className="h-6 w-36 mb-2" />
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-8 rounded-lg" />
          <Skeleton className="h-8 w-16 rounded-lg" />
          <Skeleton className="h-8 w-8 rounded-lg" />
        </div>
      </div>

      {/* Desktop grid */}
      <div className="hidden md:block">
        {/* Day headers */}
        <div className="grid grid-cols-7 gap-2 mb-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="text-center">
              <Skeleton className="h-4 w-8 mx-auto mb-1" />
              <Skeleton className="h-5 w-6 mx-auto" />
            </div>
          ))}
        </div>
        {/* Meal rows */}
        {[0, 1, 2].map((row) => (
          <div key={row} className="grid grid-cols-7 gap-2 mb-2">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="h-16 rounded-lg" />
            ))}
          </div>
        ))}
        {/* Nutrition row */}
        <div className="grid grid-cols-7 gap-2 mt-3">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="space-y-1">
              <Skeleton className="h-2 rounded-full" />
              <Skeleton className="h-2 rounded-full" />
            </div>
          ))}
        </div>
      </div>

      {/* Mobile cards */}
      <div className="md:hidden space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card-static">
            <Skeleton className="h-5 w-28 mb-3" />
            <div className="space-y-2 mb-3">
              <Skeleton className="h-12 rounded-lg" />
              <Skeleton className="h-12 rounded-lg" />
              <Skeleton className="h-12 rounded-lg" />
            </div>
            <Skeleton className="h-2 rounded-full" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading calendar...</span>
    </div>
  )
}

function CardSkeleton() {
  return (
    <div className="card-static">
      <Skeleton className="h-5 w-3/4 mb-2" />
      <div className="flex gap-2 mb-2">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-12 rounded-full" />
      </div>
      <div className="flex gap-4 mb-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-14" />
      </div>
      <Skeleton className="h-3 w-full" />
    </div>
  )
}
