import type { Stage } from '../lib/learning'

const WORDS = { 1: 'a small sprout', 2: 'a young plant', 3: 'a plant in bloom' }

/** The growing plant: a month's pace on Home, a savings goal in Goals and Jars. */
export default function Plant({ stage, size = 84 }: { stage: Stage; size?: number }) {
  const top = { 1: 38, 2: 20, 3: 14 }[stage]
  return (
    <svg className="plant" width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={`Picture of ${WORDS[stage]}`}>
      <path className="stem" d={`M32 52V${top}`} />
      <path className="leaf-light" d="M32 44C22 44 18 38 18 32c9 0 14 4 14 12zM32 40c0-9 5-13 13-13 0 8-5 13-13 13z" />
      {stage >= 2 && <path className="leaf-dark" d="M32 30c-9 0-13-5-13-11 8 0 13 4 13 11zM32 27c0-8 4-12 12-12 0 7-4 12-12 12z" />}
      {stage >= 3 && <circle className="bloom" cx="32" cy="12" r="7" />}
      <path className="pot" d="M18 52h28l-3 10H21z" />
    </svg>
  )
}
