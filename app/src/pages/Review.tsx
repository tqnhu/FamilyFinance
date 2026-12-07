import { Navigate, useSearchParams } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../auth'
import MonthTab from './MonthTab'
import YearTab from './YearTab'
import { useTags } from '../lib/tags'
import CategoryDetail from './CategoryDetail'
import PeriodPicker, { type Period } from '../components/PeriodPicker'
import { monthKey } from '../lib/category'

function ReviewTabs() {
  const [period, setPeriod] = useState<Period>({ kind: 'month', key: monthKey(new Date()) })
  const { tags } = useTags()
  const [choice, setChoice] = useState<string[]>([]) // the tag filter is kept when the period changes
  return (
    <div className="review-wide">
      <h1 className="sr-only">Review</h1>
      <div className="review-head">
        <div className="review-title" aria-hidden="true"><div className="page-title">Review</div><div className="muted small">What the family spent, and where it went</div></div>
        <PeriodPicker period={period} onChange={setPeriod} />
      </div>
      {period.kind === 'month' ? <MonthTab monthKey={period.key} tags={tags} choice={choice} setChoice={setChoice} /> : <YearTab year={period.year} tags={tags} choice={choice} setChoice={setChoice} />}
    </div>
  )
}

/** The Review page: a month or a whole year for parents, or one category's expenses when opened from Home. */
export default function Review() {
  const [params] = useSearchParams()
  const { member } = useAuth()
  const category = params.get('category')
  if (category) return <CategoryDetail categoryId={category} />
  if (member?.role !== 'parent') return <Navigate to="/" replace /> // children only come here through a category on Home
  return <ReviewTabs />
}
