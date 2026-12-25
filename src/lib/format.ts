const n0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const n2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const p2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const sgn = (n: number) => (Math.round(n) < 0 ? '−' : '')
export const inr = (n: number) => `${sgn(n)}₹${n0.format(Math.abs(n))}`
export const price = (n: number) => `₹${p2.format(n)}`
export const num = (n: number) => n2.format(n)
export function short(n: number) {
  const a = Math.abs(n), s = n < 0 ? '−₹' : '₹'
  if (a >= 1e7) return s + (a / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr'
  if (a >= 1e5) return s + (a / 1e5).toFixed(2).replace(/\.?0+$/, '') + ' L'
  if (a >= 1e4) return s + (a / 1e3).toFixed(1).replace(/\.0$/, '') + 'k'
  return s + n0.format(a)
}
/** Exact rupees up to a crore, so figures side by side share one format. */
export const money = (n: number) => (Math.abs(n) < 1e7 ? inr(n) : short(n))
export const signed = (n: number) => (Math.round(n) > 0 ? '+' : '') + inr(n)
export const pct = (n: number, d = 1) => `${+(n * 100).toFixed(d) < 0 ? '−' : ''}${Math.abs(n * 100).toFixed(d)}%`
export const signedPct = (n: number, d = 1) => (+(n * 100).toFixed(d) > 0 ? '+' : '') + pct(n, d)
export const day = (s: string) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('Sept', 'Sep')
export const month = (s: string) => new Date(s.slice(0, 7) + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }).replace('Sept', 'Sep')
export const plural = (n: number, one: string, many = one + 's') => `${n0.format(n)} ${n === 1 ? one : many}`
export const FELT = ['guessing', 'not very sure', 'fairly sure', 'very sure', 'certain']
export const SURE = ['A guess', 'Not very', 'Fairly', 'Very', 'Certain']
