import { useQuery } from '@tanstack/react-query'
import { apiClient } from '../api/client'
import { Star, Loader2 } from 'lucide-react'
import { format } from 'date-fns'

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          size={14}
          className={s <= rating ? 'text-amber-400' : 'text-gray-200'}
          fill={s <= rating ? 'currentColor' : 'none'}
        />
      ))}
    </div>
  )
}

export default function Ratings() {
  const { data, isLoading } = useQuery({
    queryKey: ['ratings'],
    queryFn: async () => (await apiClient.get('/preferences/ratings')).data,
  })

  const ratings = (data?.ratings || []) as Record<string, unknown>[]

  return (
    <div className="p-4 max-w-2xl mx-auto pb-24 md:pb-4">
      <h1 className="text-xl font-bold text-gray-900 mb-6">Meal Ratings</h1>

      {isLoading && (
        <div className="flex justify-center py-8">
          <Loader2 size={20} className="animate-spin text-remy-600" />
        </div>
      )}

      {!isLoading && ratings.length === 0 && (
        <div className="text-center py-12">
          <Star size={32} className="mx-auto text-gray-200 mb-2" />
          <p className="text-gray-500">No ratings yet. Rate meals after cooking them!</p>
        </div>
      )}

      {!isLoading && (
        <div className="space-y-3">
          {ratings.map((r, i) => (
            <div key={i} className="card flex items-start justify-between gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-gray-800 text-sm truncate">
                  {(r.meal_name as string) || (r.meal_id as string) || 'Unknown meal'}
                </p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {r.date ? format(new Date(r.date as string), 'MMM d, yyyy') : '—'}
                </p>
                {!!r.notes && <p className="text-xs text-gray-600 mt-1 italic">"{r.notes as string}"</p>}
              </div>
              <StarRating rating={(r.rating as number) || 0} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
