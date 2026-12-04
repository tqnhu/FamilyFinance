import { Link } from 'react-router-dom'
import { euro } from '../lib/money'
import { useGoals } from '../lib/goals'
import { goalStage } from '../lib/learning'
import Plant from './Plant'

/** The first family goal as a growing plant, on a child's Jars screen. Nothing is shown when there is no goal. */
export default function GardenGoal() {
  const { goals, contribs } = useGoals()
  const goal = goals.find(g => g.status === 'active')
  if (!goal) return null
  const raised = contribs.filter(c => c.goal_id === goal.id).reduce((s, c) => s + c.amount_cents, 0)
  return (
    <section className="card center-text">
      <div className="goal-plant"><Plant stage={goalStage(raised, goal.target_cents)} size={112} /></div>
      <h2>{goal.emoji} {goal.name}</h2>
      <p className="muted small">{euro(raised)} of {euro(goal.target_cents)} saved</p>
      <div className="bar big"><div className="fill ok" style={{ width: `${Math.min(100, Math.round((raised / goal.target_cents) * 100))}%` }} /></div>
      <p className="muted small">The plant blooms when the goal is full.</p>
      <Link to="/goals">See the goal</Link>
    </section>
  )
}
