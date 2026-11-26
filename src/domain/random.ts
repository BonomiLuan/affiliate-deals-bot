export type Rng = () => number

/** Fisher–Yates shuffle on a copy — the input is not mutated. */
export function shuffle<T>(arr: readonly T[], rnd: Rng = Math.random): T[] {
  const result = [...arr]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Picks a key with probability proportional to its weight. Non-positive weights are never picked. */
export function weightedPick<K extends string>(weights: Record<K, number>, rnd: Rng = Math.random): K {
  const entries = (Object.entries(weights) as [K, number][]).filter(([, w]) => w > 0)
  if (!entries.length) throw new Error('weightedPick: no positive weights')
  const total = entries.reduce((sum, [, w]) => sum + w, 0)
  let roll = rnd() * total
  for (const [key, w] of entries) {
    roll -= w
    if (roll < 0) return key
  }
  return entries[entries.length - 1][0]
}
