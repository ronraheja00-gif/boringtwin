import type { Fund, Lot, Segment } from './types'
import { decisions, onOrAfter } from './engine'

const DAY = 864e5
const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]
export const median = (x: number[]) => { const s = [...x].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }

/** How the fund did over every past stretch of this many days. */
export function fundWindows(nav: Fund['d'], days: number) {
  const end = Date.parse(nav[nav.length - 1][0]), r: number[] = []
  for (const [d, v] of nav) {
    const to = Date.parse(d) + days * DAY
    if (to > end) break
    r.push(nav[onOrAfter(nav, new Date(to).toISOString().slice(0, 10))][1] / v - 1)
  }
  if (r.length < 30) return null
  const s = r.sort((a, b) => a - b)
  return { n: s.length, up: s.filter((x) => x > 0).length / s.length, low: at(s, 0.1), mid: median(s), high: at(s, 0.9) }
}

export const BUCKETS: [string, number, number][] = [['Lost more than half', -Infinity, -0.5], ['Lost 10% to half', -0.5, -0.1], ['Within 10% either way', -0.1, 0.1], ['Gained 10% to half', 0.1, 0.5], ['Gained more than half', 0.5, Infinity]]

/** Your own past decisions of the same kind. */
export function recordFor(lots: Lot[], segment: Segment, ratings: Record<string, number>, sure: number, today: string) {
  const mine = lots.filter((l) => l.segment === segment)
  if (!mine.length) return null
  const d = decisions(mine).filter((x) => x.put > 0)
  const r = d.map((x) => x.pnl / x.put)
  const same = d.filter((x) => ratings[x.key] === sure)
  return {
    n: d.length, beat: d.filter((x) => x.gap > 0).length, mid: median(r), worst: Math.min(...r),
    buckets: BUCKETS.map(([label, lo, hi]) => ({ label, n: r.filter((x) => x >= lo && x < hi).length })),
    days: Math.max(1, Math.round(median(mine.map((l) => (Date.parse(l.close || today) - Date.parse(l.open)) / DAY)))),
    sureN: same.length, sureBeat: same.filter((x) => x.gap > 0).length,
  }
}
